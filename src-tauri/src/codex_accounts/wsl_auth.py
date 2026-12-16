# Runs inside the selected distribution. Credentials travel only over stdin/stdout.
import fcntl
import json
import os
import pathlib
import sys
import tempfile
import time


def present(path):
    try:
        path.lstat()
        return True
    except FileNotFoundError:
        return False


def read_layer(directory):
    def read(path):
        return path.read_bytes().decode("utf-8") if present(path) else None
    return {"directory": str(directory), "managed": present(directory / "managed_config.toml"),
            "config": read(directory / "config.toml"), "requirements": read(directory / "requirements.toml")}


def snapshot(home, system):
    try:
        config_path = home / "config.toml"
        config_path = config_path.resolve(strict=present(config_path))
        config = [read_layer(home), read_layer(system)]
    except (OSError, UnicodeError, RuntimeError):
        raise ValueError("accountConfigUnreadable")
    original = home / "auth.json"
    try:
        path = original.resolve(strict=present(original))
        content = path.read_bytes().decode("utf-8") if present(path) else None
    except (OSError, UnicodeError, RuntimeError):
        raise ValueError("codexAuthUnreadable")
    return {"configPath": str(config_path), "config": config, "path": str(path), "content": content}


def lock(path):
    fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
    deadline = time.monotonic() + 5
    while True:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return fd
        except BlockingIOError:
            if time.monotonic() >= deadline:
                os.close(fd)
                raise ValueError("accountLockUnavailable")
            time.sleep(.01)


def atomic_write(path, text):
    fd, name = tempfile.mkstemp(prefix=".credentials-", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as output:
            output.write(text)
            output.flush()
            os.fsync(output.fileno())
        os.replace(name, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if os.path.exists(name):
            os.unlink(name)


try:
    request = json.load(sys.stdin)
    home = pathlib.Path(request["home"])
    system = pathlib.Path(request["system"])
    if request["operation"] == "commit":
        home.mkdir(mode=0o700, parents=True, exist_ok=True)
        outer = lock(home / "auth.lock")
        inner = lock(request["path"] + ".lock")
        config_lock = lock(request["configPath"] + ".lock") if request.get("targetConfig") is not None else None
        current = snapshot(home, system)
        if any(current[key] != request[key] for key in ("config", "path", "configPath")) or current["content"] != request["expected"]:
            raise ValueError("accountAuthConflict")
        path = pathlib.Path(current["path"])
        atomic_write(path, request["target"])
        if request.get("targetConfig") is not None:
            atomic_write(pathlib.Path(current["configPath"]), request["targetConfig"])
        if (path.read_bytes().decode("utf-8") != request["target"] or
                request.get("targetConfig") is not None and pathlib.Path(current["configPath"]).read_bytes().decode("utf-8") != request["targetConfig"]):
            raise ValueError("accountAuthConflict")
        current = {"ok": True}
    else:
        current = snapshot(home, system)
    print(json.dumps(current))
except Exception as error:
    code = str(error) if isinstance(error, ValueError) and str(error) in ("accountConfigUnreadable", "codexAuthUnreadable", "accountAuthConflict", "accountLockUnavailable") else "accountWslToolsRequired"
    print(json.dumps({"error": code}))
    sys.exit(1)
