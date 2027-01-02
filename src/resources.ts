import { brotliDecompressSync } from 'zlib';
import packed from 'virtual:resources';

// The embedded resource: folder, file name and text of each file. See `packResources` in <root>/vite.config.ts.
export default JSON.parse(brotliDecompressSync(Buffer.from(packed, 'base64')).toString()) as [string, string, string][];
