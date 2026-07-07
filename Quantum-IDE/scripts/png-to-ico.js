
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pngPath = path.join(__dirname, '../electron/assets/icon.png');
const icoPath = path.join(__dirname, '../electron/assets/icon.ico');

try {
    if (!fs.existsSync(pngPath)) {
        console.error('Error: Source PNG icon not found at:', pngPath);
        process.exit(1);
    }

    const pngBuffer = fs.readFileSync(pngPath);
    console.log(`Read PNG: ${pngBuffer.length} bytes`);

    // Basic ICO Header
    // Reserved (2), Type (2), Count (2)
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0); // Reserved
    header.writeUInt16LE(1, 2); // Type 1 = ICO
    header.writeUInt16LE(1, 4); // Count = 1 image

    // Directory Entry
    // Width (1), Height (1), ColorCount (1), Reserved (1), Planes (2), BitCount (2), BytesInRes (4), ImageOffset (4)
    const entry = Buffer.alloc(16);
    entry.writeUInt8(0, 0); // Width 0 = 256px or more
    entry.writeUInt8(0, 1); // Height 0 = 256px or more
    entry.writeUInt8(0, 2); // Color count 0 = No palette
    entry.writeUInt8(0, 3); // Reserved
    entry.writeUInt16LE(1, 4); // Planes
    entry.writeUInt16LE(32, 6); // BitCount
    entry.writeUInt32LE(pngBuffer.length, 8); // Size
    entry.writeUInt32LE(6 + 16, 12); // Offset (Header + 1 Entry)

    const icoBuffer = Buffer.concat([header, entry, pngBuffer]);

    fs.writeFileSync(icoPath, icoBuffer);
    console.log(`Created ICO: ${icoPath} (${icoBuffer.length} bytes)`);
    console.log('Success! valid ICO created.');

} catch (err) {
    console.error('Error creating ICO:', err);
    process.exit(1);
}
