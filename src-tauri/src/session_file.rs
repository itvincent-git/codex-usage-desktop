use std::{
    fs::{File, Metadata},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::Path,
    time::SystemTime,
};

pub(crate) fn is_session_file(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.ends_with(".jsonl") || name.ends_with(".jsonl.zst"))
}

pub(crate) fn open_session_file(path: &Path) -> io::Result<Box<dyn BufRead>> {
    let file = File::open(path)?;
    if path.extension().is_some_and(|extension| extension == "zst") {
        let decoder = zstd::stream::read::Decoder::new(file)?;
        Ok(Box::new(BufReader::new(decoder)))
    } else {
        Ok(Box::new(BufReader::new(file)))
    }
}

pub(crate) fn read_session_file(path: &Path) -> Result<String, String> {
    let mut content = String::new();
    let result = open_session_file(path).and_then(|mut reader| reader.read_to_string(&mut content));
    result.map_err(|error| format!("Failed to read session {}: {error}", path.display()))?;
    Ok(content)
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct FileId {
    created: Option<SystemTime>,
    #[cfg(unix)]
    inode: (u64, u64),
}

impl FileId {
    pub(crate) fn new(metadata: &Metadata) -> Self {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;
        Self {
            created: metadata.created().ok(),
            #[cfg(unix)]
            inode: (metadata.dev(), metadata.ino()),
        }
    }
}

// Only resume plain logs at a complete line. Check both the file identity
// and the bytes at the boundary in case the writer truncated and reused it.
pub(crate) struct LogCursor {
    id: FileId,
    offset: u64,
    tail: Vec<u8>,
}

pub(crate) fn read_update(
    path: &Path,
    previous: Option<&LogCursor>,
) -> Result<(String, bool, Option<LogCursor>), String> {
    if path.extension().is_some_and(|extension| extension == "zst") {
        return Ok((read_session_file(path)?, false, None));
    }
    let read = || -> io::Result<_> {
        let mut file = File::open(path)?;
        let metadata = file.metadata()?;
        let id = FileId::new(&metadata);
        let mut offset = 0;
        if let Some(cursor) = previous.filter(|c| c.id == id && metadata.len() > c.offset) {
            file.seek(SeekFrom::Start(cursor.offset - cursor.tail.len() as u64))?;
            let mut tail = vec![0; cursor.tail.len()];
            file.read_exact(&mut tail)?;
            if tail == cursor.tail {
                offset = cursor.offset;
            }
        }
        file.seek(SeekFrom::Start(offset))?;
        let mut text = String::new();
        file.take(metadata.len() - offset)
            .read_to_string(&mut text)?;
        let cursor = text.ends_with('\n').then(|| LogCursor {
            id,
            offset: offset + text.len() as u64,
            tail: text.as_bytes()[text.len().saturating_sub(512)..].to_vec(),
        });
        Ok((text, offset != 0, cursor))
    };
    read().map_err(|error| format!("Failed to read session {}: {error}", path.display()))
}
