# Quantum-IDE Rules

## Build and Deploy
- NEVER run the local developer server script `start.sh` or `npm run dev` to start the interface.
- ALWAYS use the following command to deploy and build the setup installer:
  `wsl -d Ubuntu-24.04 -e bash -c "/home/moustafa/Quantum-IDE/build-and-deploy-quantum.sh" 2>&1`
