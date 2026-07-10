import os
from PIL import Image

# Path configurations
src_img_path = '/home/moustafa/Quantum-IDE/Quantum-IDE/electron/assets/icon.png'
backup_img_path = '/home/moustafa/Quantum-IDE/Quantum-IDE/electron/assets/icon_original_backup.png'
dest_dir = '/home/moustafa/quantum-vscode/resources/win32'
electron_assets_dir = '/home/moustafa/Quantum-IDE/Quantum-IDE/electron/assets'

# 1. Load original logo image (backup if not already backed up)
if not os.path.exists(backup_img_path):
    print("Creating backup of original logo...")
    os.rename(src_img_path, backup_img_path)

orig_img = Image.open(backup_img_path)

# 2. Create a new transparent canvas (512x512) and paste the shrunk logo (90% size) centered
print("Shrinking logo by 10% (adding margins)...")
img = Image.new('RGBA', orig_img.size, (0, 0, 0, 0))
shrink_factor = 0.90
new_w = int(orig_img.size[0] * shrink_factor)
new_h = int(orig_img.size[1] * shrink_factor)
resized_logo = orig_img.resize((new_w, new_h), Image.Resampling.LANCZOS)

offset_x = (orig_img.size[0] - new_w) // 2
offset_y = (orig_img.size[1] - new_h) // 2
img.paste(resized_logo, (offset_x, offset_y), resized_logo if resized_logo.mode == 'RGBA' else None)

# Save the new shrunk PNG
img.save(src_img_path, 'PNG')
print(f"Saved shrunk PNG to {src_img_path}")

# 3. Generate Inno Setup BMPs
sizes_big = {
    100: (164, 314),
    125: (205, 393),
    150: (246, 471),
    175: (287, 550),
    200: (328, 628),
    225: (369, 707),
    250: (410, 785)
}

sizes_small = {
    100: (55, 55),
    125: (69, 69),
    150: (83, 83),
    175: (96, 96),
    200: (110, 110),
    225: (124, 124),
    250: (138, 138)
}

# Generate inno-big-*.bmp
print("Generating Inno Setup large wizard images...")
for scale, size in sizes_big.items():
    bg = Image.new('RGB', size, (255, 255, 255))
    logo_w = size[0] - 20
    logo_resized = img.resize((logo_w, logo_w), Image.Resampling.LANCZOS)
    x = 10
    y = (size[1] - logo_w) // 2
    if logo_resized.mode == 'RGBA':
        bg.paste(logo_resized, (x, y), logo_resized)
    else:
        bg.paste(logo_resized, (x, y))
    bg.save(os.path.join(dest_dir, f'inno-big-{scale}.bmp'), 'BMP')

# Generate inno-small-*.bmp
print("Generating Inno Setup small wizard images...")
for scale, size in sizes_small.items():
    bg = Image.new('RGB', size, (255, 255, 255))
    logo_resized = img.resize(size, Image.Resampling.LANCZOS)
    if logo_resized.mode == 'RGBA':
        bg.paste(logo_resized, (0, 0), logo_resized)
    else:
        bg.paste(logo_resized, (0, 0))
    bg.save(os.path.join(dest_dir, f'inno-small-{scale}.bmp'), 'BMP')

# 4. Generate multi-size code.ico and icon.ico files
icon_sizes = [256, 128, 64, 48, 32, 24, 16]

print("Generating multi-size ICO files...")
# Save in VS Code resources
img.save(os.path.join(dest_dir, 'code.ico'), sizes=[(sz, sz) for sz in icon_sizes])
# Save in Electron assets
img.save(os.path.join(electron_assets_dir, 'icon.ico'), sizes=[(sz, sz) for sz in icon_sizes])

print("All branding images generated successfully with 10% shrunk logo!")
