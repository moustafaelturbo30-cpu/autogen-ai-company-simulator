import fs from 'fs-extra';
import path from 'path';
import archiver from 'archiver';
import { fileURLToPath } from 'url';

// Helper to get __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const projectName = process.argv[2] || 'project-output';
const buildDir = path.resolve(__dirname, '..', 'dist');
const outputBaseDir = path.resolve(__dirname, '..', 'outputs');
const outputDir = path.join(outputBaseDir, projectName);
const zipPath = path.join(outputBaseDir, `${projectName}.zip`);

async function bundle() {
  try {
    // 1. Check if build directory exists
    if (!fs.existsSync(buildDir)) {
      console.error(`Error: Build directory not found at ${buildDir}`);
      console.error('Please run "npm run build" before bundling.');
      process.exit(1);
    }
    
    console.log(`Starting bundle process for project: ${projectName}`);

    // 2. Create output directory and copy built files
    console.log(`Creating output directory at: ${outputDir}`);
    await fs.ensureDir(outputDir);
    console.log(`Copying files from ${buildDir} to ${outputDir}`);
    await fs.copy(buildDir, outputDir);
    
    // 3. Create a zip archive
    console.log(`Creating zip file at: ${zipPath}`);
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', {
      zlib: { level: 9 } // Sets the compression level.
    });
    
    // Listen for all archive data to be written
    output.on('close', function() {
      console.log(`Successfully created zip archive: ${archive.pointer()} total bytes`);
      console.log(`Project bundled at: ${zipPath}`);
    });
    
    archive.on('warning', function(err) {
      if (err.code === 'ENOENT') {
        console.warn('Archive warning:', err);
      } else {
        throw err;
      }
    });

    archive.on('error', function(err) {
      throw err;
    });

    // Pipe archive data to the file
    archive.pipe(output);

    // Append files from the output directory
    archive.directory(outputDir, false);

    // Finalize the archive (this is when the zip is written)
    await archive.finalize();

  } catch (err) {
    console.error('An error occurred during bundling:', err);
    process.exit(1);
  }
}

bundle();
