document.getElementById('grant-btn').addEventListener('click', () => {
  const errorMsg = document.getElementById('error-msg');
  errorMsg.style.display = 'none';

  navigator.mediaDevices.getUserMedia({ audio: true })
    .then((stream) => {
      // Release tracks
      stream.getTracks().forEach(track => track.stop());
      
      // Save permission state to extension storage directly
      chrome.storage.local.set({ micPermissionGranted: true }, () => {
        // Close the tab
        window.close();
      });
    })
    .catch((err) => {
      console.error('Permission denied or failed:', err);
      errorMsg.textContent = 'Error: ' + err.message + '. Please check system preferences.';
      errorMsg.style.display = 'block';
    });
});
