'use strict';

const micButton = document.getElementById('mic');
const cameraButton = document.getElementById('camera');

window.callIndicator.onTick((text) => {
  document.getElementById('time').textContent = text;
});

window.callIndicator.onStatus(({ micOn, cameraOn }) => {
  micButton.classList.toggle('off', !micOn);
  cameraButton.classList.toggle('off', !cameraOn);
});

micButton.addEventListener('click', () => window.callIndicator.toggleMic());
cameraButton.addEventListener('click', () => window.callIndicator.toggleCamera());
