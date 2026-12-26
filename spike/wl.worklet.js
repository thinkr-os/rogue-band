registerProcessor('spike', class extends AudioWorkletProcessor { constructor() { super(); this.port.postMessage('worklet-alive'); } process() { return true; } });
