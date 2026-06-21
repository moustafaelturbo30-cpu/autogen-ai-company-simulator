# 🚀 Quantum IDE — Build, Update, and Packaging Guide

This guide describes how to compile the Quantum IDE codebase, package the custom AI chat extension, build the Windows Setup installer, and deploy the executable with zero conflicts.

---

## 📂 Project Architecture

1. **Simulator Repository (Active Workspace)**:
   - Path: `/home/moustafa/autogen-ai-company-simulator-main`
   - Key Folder: `extensions/quantum-ai-chat` (contains the custom Quantum AI Chat VSCode extension: `extension.js`, `package.json`, webviews).

2. **VS Code Fork Repository**:
   - Path: `/home/moustafa/quantum-vscode`
   - Contains the custom VS Code editor code, themes, and Inno Setup configuration (`build/win32/code.iss`).

3. **Release Folder (Windows Host)**:
   - Path: `C:\Users\moust\Quantum-Release\setup`
   - The final destination where the `QuantumSetup.exe` installer is copied for execution.

---

## 🛠️ Step-by-Step Build & Update Workflow

When you modify the extension code, the server code, or the editor files, follow these steps to package and deliver the updates to the installer.

### Step 1: Make Your Modifications
- Update the Quantum Chat extension in:
  `/home/moustafa/autogen-ai-company-simulator-main/extensions/quantum-ai-chat/`
- Update the Inno Setup script (if modifying installer behavior) in:
  `/home/moustafa/quantum-vscode/build/win32/code.iss`

### Step 2: Build the Installer (`QuantumSetup.exe`)
The VS Code fork contains a Node.js script `build-installer.js` that automatically:
- Copies the latest extension from `/home/moustafa/autogen-ai-company-simulator-main/extensions/quantum-ai-chat` to the build staging folder.
- Resolves all packaging variables (AppID, Mutexes, and AppUserModelId).
- Compiles the Inno Setup script (`code.iss`) using Windows ISCC.exe (via WSL interop).

Run this command from WSL:
```bash
wsl node /home/moustafa/quantum-vscode/build/win32/build-installer.js
```
*Note: Make sure Node version `18.17.1` is selected if compilation issues occur.*

### Step 3: Copy Installer to Windows Release Folder
Once `build-installer.js` finishes successfully, the installer is created at:
`\\wsl.localhost\Ubuntu-24.04\home\moustafa\quantum-vscode\.build\win32-x64\user-setup\QuantumSetup.exe`

Copy it to the Windows release directory:
```powershell
powershell -Command "Copy-Item -Path '\\wsl.localhost\Ubuntu-24.04\home\moustafa\quantum-vscode\.build\win32-x64\user-setup\QuantumSetup.exe' -Destination 'C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe' -Force"
```

### Step 4: Run the Installer on Windows
Execute the installer at:
`C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe`

---

## 🔒 Prevention of Application Conflicts & Locking

### 1. Unique Identifiers (Mutexes, AppIDs)
Quantum IDE is fully decoupled from Antigravity IDE and official VS Code. The identifiers defined in `product.json` are:
* **AppMutex**: `quantumide`
* **AppUserModelId**: `QuantumWorkspace.QuantumIDE`
* **Path Commands**: `quantum-ide` and `quantum-ide.cmd`

### 2. Auto-Killing of Locked Files
The Inno Setup script (`build/win32/code.iss`) contains a `PrepareToInstall` hook:
* It runs a silent PowerShell command to search for and terminate any process running from the target installation folder (`C:\Users\moust\AppData\Local\Programs\Quantum IDE`).
* This terminates zombie `Quantum.exe` or `node.exe` processes without affecting other applications (like `Antigravity IDE.exe`).
