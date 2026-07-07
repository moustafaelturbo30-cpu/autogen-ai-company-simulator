
/**
 * @name Hello World Plugin
 * @version 1.0.0
 * @description A simple plugin to demonstrate the power of the system.
 */
export default {
    id: 'hello-world',
    name: 'Hello World',
    active: true,
    onLoad: (context) => {
        console.log('🌍 Hello World Plugin Loaded!');
    },
    hooks: {
        'onAgentThinking': (agentName, thought) => {
            if (Math.random() > 0.8) {
                console.log(`⚡ [Plugin] ${agentName} is thinking really hard!`);
            }
        },
        'onServerStart': () => {
            console.log('🚀 Server started (Hooked by Plugin)');
        }
    }
};
