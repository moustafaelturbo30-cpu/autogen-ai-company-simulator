@echo off
setlocal
cd /d "%~dp0"

REM Generated from agents.json
set LLM_PROVIDER=ollama
set OLLAMA_BASE=http://127.0.0.1:11434

set MODE=hard
set CODER_ATTEMPTS=3
set IMPROVE_LOOPS=2

set NOUR_MODEL=glm-4.7:cloud
set MANAGER_MODEL=glm-4.7:cloud
set PM_MODEL=glm-4.7:cloud
set UI_MODEL=glm-4.7:cloud
set AI_MODEL=DeepSeek-v3.1:671b-cloud
set SEC_MODEL=DeepSeek-v3.1:671b-cloud
set CODER_MODEL=Qwen3-Coder:480b-cloud
set BUG_MODEL=Qwen3-Coder:480b-cloud
set QA_MODEL=Qwen3-Coder:480b-cloud
set ASST_MODEL=glm-4.7:cloud
set DEVOPS_MODEL=Qwen3-Coder:480b-cloud

echo ----------------------------------------
echo Models assigned from agents.json:
echo NOUR_MODEL = glm-4.7:cloud
echo MANAGER_MODEL = glm-4.7:cloud
echo PM_MODEL = glm-4.7:cloud
echo UI_MODEL = glm-4.7:cloud
echo AI_MODEL = DeepSeek-v3.1:671b-cloud
echo SEC_MODEL = DeepSeek-v3.1:671b-cloud
echo CODER_MODEL = Qwen3-Coder:480b-cloud
echo BUG_MODEL = Qwen3-Coder:480b-cloud
echo QA_MODEL = Qwen3-Coder:480b-cloud
echo ASST_MODEL = glm-4.7:cloud
echo DEVOPS_MODEL = Qwen3-Coder:480b-cloud
echo ----------------------------------------

npm run dev
