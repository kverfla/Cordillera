// Firebase settings for sign-in and sync. See FIREBASE_SETUP.md.
// Leave as null to run the app without accounts (dives stay on each device).
// These values identify your Firebase project; they are not passwords. Access to
// each person's dives is protected by the rules in firestore.rules.
window.DIVELOG_FIREBASE = null;

/* Replace null above with the block Firebase gives you, for example:
window.DIVELOG_FIREBASE = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.firebasestorage.app",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abc123"
};
*/
