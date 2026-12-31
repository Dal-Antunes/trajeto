// Entrega o som cru do microfone, sem compressão.
registerProcessor('captura',class extends AudioWorkletProcessor{process(e){const c=e[0][0];if(c)this.port.postMessage(c.slice());return true}});
