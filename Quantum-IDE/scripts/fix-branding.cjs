const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const inputPath = path.join(__dirname, '../public/logo.png');
const electronIconPath = path.join(__dirname, '../electron/assets/icon.png');
const srcAssetsDir = path.join(__dirname, '../src/assets');
const srcLogoPath = path.join(srcAssetsDir, 'logo.png');

async function fixBranding() {
    try {
        console.log('🔄 Processing logo...');

        // 1. Trim whitespace (Crop) for Desktop Icon
        // This fixes the "baby small" icon issue by removing transparent borders
        const image = sharp(inputPath);
        const metadata = await image.metadata();
        console.log(`Original size: ${metadata.width}x${metadata.height}`);

        await image
            .trim() // Removes transparent border
            .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }) // Resize to standard icon size
            .toFile(electronIconPath);

        console.log(`✅ Created optimized desktop icon at: ${electronIconPath}`);

        // 2. Fix Build Error (Missing src/assets)
        if (!fs.existsSync(srcAssetsDir)) {
            fs.mkdirSync(srcAssetsDir, { recursive: true });
        }

        // Copy original (or trimmed? let's use trimmed used for consistency) to src/assets
        // Actually, for the UI, let's keep the original if the UI was designed around it, 
        // BUT the user complained about small UI elements too. Let's use the trimmed version everywhere?
        // No, UI layouts might break. Let's start with just copying the original to src/assets to fix the build 
        // first, as ensuring the build works is critical.
        // Wait, `sharp` is async.

        fs.copyFileSync(inputPath, srcLogoPath);
        console.log(`✅ Fixed build asset at: ${srcLogoPath}`);

    } catch (error) {
        console.error('❌ Error processing branding:', error);
    }
}

fixBranding();
