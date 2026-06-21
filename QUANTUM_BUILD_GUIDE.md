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

To make building and packaging fully automated and foolproof, there is a unified build script: [build-and-deploy-quantum.sh](file:///home/moustafa/autogen-ai-company-simulator-main/build-and-deploy-quantum.sh) located in the simulator workspace root.

This script automatically:
1. Compiles the Webview React code (`npm run build` inside `webview-ui`).
2. Syncs the compiled `dist` folder to both the staged extension directory and the VSCode source folder.
3. Builds the Inno Setup installer.
4. Copies the output installer directly to the Windows Release folder (`C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe`).

### How to Build & Deploy:
Simply run the following command from WSL:
```bash
/home/moustafa/autogen-ai-company-simulator-main/build-and-deploy-quantum.sh
```

Once the script completes, execute the installer on Windows:
```
C:\Users\moust\Quantum-Release\setup\QuantumSetup.exe
```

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
