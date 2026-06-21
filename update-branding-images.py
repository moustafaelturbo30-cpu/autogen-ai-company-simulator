import os
from PIL import Image

src_img_path = '/home/moustafa/autogen-ai-company-simulator-main/autogen-ai-company-simulatorW/electron/assets/icon.png'
dest_dir = '/home/moustafa/quantum-vscode/resources/win32'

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

img = Image.open(src_img_path)

# Generate inno-big-*.bmp
for scale, size in sizes_big.items():
    # Create white background
    bg = Image.new('RGB', size, (255, 255, 255))
    # Resize the logo to fit within the width with some padding
    logo_w = size[0] - 20
    logo_resized = img.resize((logo_w, logo_w), Image.Resampling.LANCZOS)
    
    # Calculate position to center horizontally and vertically
    x = 10
    y = (size[1] - logo_w) // 2
    
    # Paste logo using alpha channel as mask
    if logo_resized.mode == 'RGBA':
        bg.paste(logo_resized, (x, y), logo_resized)
    else:
        bg.paste(logo_resized, (x, y))
        
    bg.save(os.path.join(dest_dir, f'inno-big-{scale}.bmp'), 'BMP')

# Generate inno-small-*.bmp
for scale, size in sizes_small.items():
    bg = Image.new('RGB', size, (255, 255, 255))
    logo_resized = img.resize(size, Image.Resampling.LANCZOS)
    if logo_resized.mode == 'RGBA':
        bg.paste(logo_resized, (0, 0), logo_resized)
    else:
        bg.paste(logo_resized, (0, 0))
    bg.save(os.path.join(dest_dir, f'inno-small-{scale}.bmp'), 'BMP')

# Generate code.ico (multiple sizes)
icon_sizes = [256, 128, 64, 48, 32, 24, 16]
img.save(os.path.join(dest_dir, 'code.ico'), sizes=[(sz, sz) for sz in icon_sizes])

print("All branding images generated successfully!")
