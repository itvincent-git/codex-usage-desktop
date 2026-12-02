import { createServer } from "node:net";

export async function availablePort(): Promise<number> {
  const socket = createServer();
  const port = await new Promise<number>((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (address && typeof address !== "string") resolve(address.port);
      else reject(new Error("Could not allocate a port for the second Tauri app"));
    });
  });
  await new Promise<void>((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}
