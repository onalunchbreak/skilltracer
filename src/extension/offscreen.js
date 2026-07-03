let mediaRecorder = null;
let audioChunks = [];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'START_AUDIO_RECORDING') {
    startRecording()
      .then(() => sendResponse({ success: true }))
      .catch((e) => sendResponse({ success: false, error: e.message }));
    return true; // Keep message channel open for async response
  } else if (request.type === 'STOP_AUDIO_RECORDING') {
    stopRecording()
      .then((base64Audio) => sendResponse({ success: true, audio: base64Audio }))
      .catch((e) => sendResponse({ success: false, error: e.message }));
    return true;
  }
});

async function startRecording() {
  audioChunks = [];
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });

  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      audioChunks.push(event.data);
    }
  };

  mediaRecorder.start();
}

function stopRecording() {
  return new Promise((resolve, reject) => {
    if (!mediaRecorder) {
      return reject(new Error('No active recording'));
    }

    mediaRecorder.onstop = () => {
      const blob = new Blob(audioChunks, { type: 'audio/webm' });
      // Convert Blob to Base64
      const reader = new FileReader();
      reader.onloadend = () => {
        // Stop all tracks to release mic
        mediaRecorder.stream.getTracks().forEach(track => track.stop());
        mediaRecorder = null;
        resolve(reader.result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    };

    mediaRecorder.stop();
  });
}
