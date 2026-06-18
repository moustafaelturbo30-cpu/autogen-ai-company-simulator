# Autogen AI Company Simulator (Ollama Local Interface)

This project is a sophisticated simulation of a fully autonomous AI company, re-engineered to run locally on your machine using **Ollama**. It features a team of 12 specialized AI agents who collaborate to take any user request from a simple idea to a complete, downloadable software project.

## ⚙️ How to Run Locally (Safe Instructions)

To get this project running safely on your machine, follow these steps.

### Prerequisites

1.  **Node.js & npm**: Make sure you have Node.js (version 18 or newer) and npm installed. You can get them from [nodejs.org](https://nodejs.org/).
2.  **Ollama**: Install and run Ollama on your system. Follow the instructions at [ollama.ai](https://ollama.ai/).
3.  **Ollama Model**: Pull a powerful model that supports JSON output. `llama3` is highly recommended.
    ```bash
    ollama pull llama3
    ```
    *Ensure Ollama is running in the background before starting the application.*

### Installation & Launch

1.  **Clone or Download**: Get all the project files into a folder on your computer.
2.  **Install Dependencies**: Open your terminal or command prompt, navigate to the project's root directory, and run:
    ```bash
    npm install
    ```
3.  **Run the Development Server**: Once the installation is complete, start the app with:
    ```bash
    npm run dev
    ```
    *Alternatively, Windows users can double-click the `run.bat` file, which performs steps 2 and 3 automatically.*

4.  **Open in Browser**: Your terminal will display a local URL (usually `http://localhost:5173`). Open this link in your web browser to start using the AI company simulator.

---

##  diagnosing Problems (Troubleshooting)

If the web page appears blank or something isn't working:

1.  **Check the Terminal**: Look at the terminal where you ran `npm run dev` for any error messages.
2.  **Check the Browser Console**:
    *   In your web browser, press `F12` or `Ctrl+Shift+I` (Cmd+Opt+I on Mac) to open the Developer Tools.
    *   Click on the **"Console"** tab.
    *   Any errors preventing the app from loading will be displayed here in red. Copy these messages if you need to ask for help.
3.  **Check Logs**: For issues related to the AI agent simulation itself, the main log is visible on the web interface. This application does not write error logs to the local filesystem for security reasons.

---

## 📦 Building and Packaging Your Project

Once the AI has generated a project you're happy with, you can build and package it into a downloadable zip file.

1.  **Build the Application**: Run the following command in your terminal to create a production-ready build in the `dist/` folder.
    ```bash
    npm run build
    ```
2.  **Bundle the Output**: After the build is complete, run the bundling script. You can provide a name for your project.
    ```bash
    npm run bundle-output -- my-awesome-project
    ```
    *If you don't provide a name, it will default to `project-output`.*

3.  **Find Your ZIP File**: A new folder named `outputs/` will be created in your project directory. Inside, you will find your bundled project, for example: `outputs/my-awesome-project.zip`.

---

## 🤖 The AI Team

1.  **أحمد – المدير العام**: The coordinator and final decision-maker.
2.  **عُمر – قائد البرمجة**: Handles backend, APIs, and system architecture.
3.  **ليلى – مصممة الواجهة**: Designs the frontend UI/UX.
4.  **سامي – خبير الذكاء الاصطناعي**: Integrates AI/ML models and features.
5.  **يوسف – مسؤول DevOps**: Manages deployment, packaging, and final delivery.
6.  **سارة – خبيرة الأمن السيبراني**: Ensures the project is secure.
7.  **نور – مهندسة البرومبت**: Refines communication with the core AI models.
8.  **زياد – مصمم الرسوم**: Creates graphics and visual assets.
9.  **رنا – مديرة المشاريع**: Handles planning, analysis, and task breakdown.
10. **كريم – مساعد الفريق العام**: Provides real-time support and coordination.
11. **فهد – مراقب الأخطاء**: Performs automated debugging and code correction.
12. **هدى – مراجعة الجودة**: Conducts the final quality check before delivery.
