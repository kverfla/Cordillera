// Sign-in and sync, like the dive log: Google or email/password through
// Firebase, with the collection stored per account in Firestore. Uses the same
// Firebase project as the dive log, so one account serves both apps.
import * as collection from "./collection.js";

const $ = (sel) => document.querySelector(sel);
const FB = "vendor/firebase-13.4.0/firebase-";

let auth = null;
let db = null;
let user = null;
let stopCloud = null;
let pending = false;
let problem = null; // a sync problem to explain in the account dialog
let signUp = false;

const AUTH_MSG = {
  "auth/invalid-credential": "Email or password doesn't match.",
  "auth/wrong-password": "Email or password doesn't match.",
  "auth/user-not-found": "No account with that email. Choose Create account.",
  "auth/email-already-in-use": "There is already an account with that email. Choose Sign in.",
  "auth/weak-password": "Use a password of at least 6 characters.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/missing-password": "Enter your password.",
  "auth/network-request-failed": "No connection. Connect to the internet to sign in.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes, or reset your password.",
  "auth/unauthorized-domain": "This website isn't on the Firebase project's authorized domains yet (see minifig-id/SYNC_SETUP.md).",
  "auth/operation-not-allowed": "That sign-in method isn't switched on in the Firebase project yet.",
};
const authMessage = (e) =>
  AUTH_MSG[e?.code] ??
  (e?.code === "auth/popup-closed-by-user" || e?.code === "auth/cancelled-popup-request" ? "" : "Something went wrong. Please try again.");

const loadScript = (src) =>
  new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = no;
    document.head.append(s);
  });

export async function initSync() {
  const cfg = window.MINIFIG_FIREBASE;
  if (!cfg || window.self !== window.top) return; // not configured, or embedded
  $("#acct").hidden = false;
  try {
    for (const part of ["app", "auth", "firestore"]) await loadScript(`${FB}${part}-compat.js`);
    const firebase = window.firebase;
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();
    await db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); // offline copy of the synced collection
    auth.getRedirectResult().catch((e) => ($("#aErr").textContent = authMessage(e)));
    auth.onAuthStateChanged((u) => {
      user = u;
      stopCloud?.();
      stopCloud = null;
      problem = null;
      if (u) startCloud(u);
      else collection.useLocal();
      accountUI();
    });
  } catch (err) {
    $("#acct").hidden = true;
    console.warn("Sync unavailable", err);
  }
}

function startCloud(u) {
  const col = db.collection("users").doc(u.uid).collection("minifigs");
  let offered = false;
  stopCloud = collection.useCloud(db, col, {
    onSnapshotInfo: ({ pending: p, fromCache }) => {
      pending = p;
      problem = null;
      accountUI();
      if (!fromCache && !offered) {
        offered = true;
        offerMerge(u.uid);
      }
    },
    onError: (err) => {
      problem =
        err?.code === "permission-denied"
          ? "Sync for Minifig ID isn't switched on in the Firebase project yet: its database rules need the Minifig ID section (see minifig-id/SYNC_SETUP.md). Your figures are kept on this device meanwhile."
          : "Couldn't reach your synced collection. Your figures are kept on this device meanwhile.";
      stopCloud?.();
      stopCloud = null;
      collection.useLocal();
      accountUI();
    },
  });
}

function offerMerge(uid) {
  const flag = `minifig.merge.${uid}`;
  if (sessionStorage.getItem(flag)) return;
  sessionStorage.setItem(flag, "1");
  const onlyHere = collection.localItems().filter((e) => !collection.find(e));
  if (!onlyHere.length) return;
  const n = onlyHere.length;
  $("#mergeP").textContent =
    `${n} figure${n > 1 ? "s are" : " is"} saved only on this device. Add ${n > 1 ? "them" : "it"} to your account so ${n > 1 ? "they show" : "it shows"} up on all your devices? Figures already in your account are left alone.`;
  $("#mergeGo").onclick = async () => {
    $("#mergeDlg").close();
    const added = await collection.addAllToCloud(onlyHere).catch(() => 0);
    toast(`Added ${added} figure${added === 1 ? "" : "s"} to your account`);
  };
  $("#mergeDlg").showModal();
}

function accountUI() {
  const btn = $("#acct");
  if (user) {
    const name = (user.displayName || user.email || "You").trim();
    btn.textContent = "";
    btn.append(Object.assign(document.createElement("i"), { textContent: name[0].toUpperCase() }));
    btn.append(Object.assign(document.createElement("span"), { textContent: problem ? "Not synced" : pending ? "Syncing…" : "Synced" }));
    btn.setAttribute("aria-label", `Account: ${name}`);
  } else {
    btn.textContent = "Sign in";
    btn.removeAttribute("aria-label");
  }
  $("#acctOut").hidden = !!user;
  $("#acctIn").hidden = !user;
  $("#acctT").textContent = user ? "Your account" : "Sign in";
  if (user) {
    $("#aWho").textContent = user.email || user.displayName || "";
    const n = collection.list().length;
    $("#aSync").textContent = problem
      ? ""
      : !navigator.onLine
        ? "Offline. Changes are kept on this device and sync when you reconnect."
        : pending
          ? "Sending your latest changes…"
          : `All ${n} figure${n === 1 ? "" : "s"} in your collection synced.`;
    $("#aProblem").textContent = problem || "";
    $("#aProblem").hidden = !problem;
  }
  $("#savedWhere").textContent = user && !problem ? "Synced to your account" : "On this device";
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3500);
}

function setSegment(up) {
  signUp = up;
  $("#sIn").setAttribute("aria-pressed", String(!up));
  $("#sUp").setAttribute("aria-pressed", String(up));
  $("#aGo").textContent = up ? "Create account" : "Sign in";
  $("#aForgot").hidden = up;
  $("#aPass").autocomplete = up ? "new-password" : "current-password";
  $("#aErr").textContent = "";
}

// ---------- dialog wiring ----------
$("#acct").addEventListener("click", () => {
  accountUI();
  $("#aErr").textContent = $("#aErr2").textContent = "";
  $("#acctDlg").showModal();
});
$("#acctX").addEventListener("click", () => $("#acctDlg").close());
$("#sIn").addEventListener("click", () => setSegment(false));
$("#sUp").addEventListener("click", () => setSegment(true));
$("#mergeNo").addEventListener("click", () => $("#mergeDlg").close());

$("#gSign").addEventListener("click", async () => {
  if (!auth) return;
  $("#aErr").textContent = "";
  const provider = new window.firebase.auth.GoogleAuthProvider();
  try {
    await auth.signInWithPopup(provider);
    $("#acctDlg").close();
    toast("Signed in");
  } catch (e) {
    if (/popup-blocked|operation-not-supported/.test(e?.code || "")) {
      try {
        await auth.signInWithRedirect(provider);
      } catch (x) {
        $("#aErr").textContent = authMessage(x);
      }
    } else {
      $("#aErr").textContent = authMessage(e);
    }
  }
});

$("#authF").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!auth) return;
  const email = $("#aEmail").value.trim();
  const pass = $("#aPass").value;
  $("#aErr").textContent = "";
  $("#aGo").disabled = true;
  try {
    if (signUp) await auth.createUserWithEmailAndPassword(email, pass);
    else await auth.signInWithEmailAndPassword(email, pass);
    $("#acctDlg").close();
    $("#aPass").value = "";
    toast(signUp ? "Account created. Your collection now syncs." : "Signed in");
  } catch (x) {
    $("#aErr").textContent = authMessage(x);
  }
  $("#aGo").disabled = false;
});

$("#aForgot").addEventListener("click", async () => {
  const email = $("#aEmail").value.trim();
  if (!email) {
    $("#aErr").textContent = "Type your email above, then tap Forgot password.";
    return;
  }
  try {
    await auth.sendPasswordResetEmail(email);
    $("#aErr").textContent = "";
    toast("Check your email for a reset link");
  } catch (x) {
    $("#aErr").textContent = authMessage(x);
  }
});

$("#aOut").addEventListener("click", async () => {
  await auth.signOut();
  $("#acctDlg").close();
  toast("Signed out. Showing figures saved on this device.");
});

let clearArmed = false;
$("#aClear").addEventListener("click", async () => {
  if (!clearArmed) {
    clearArmed = true;
    $("#aClear").textContent = "Tap again to delete";
    $("#aErr2").textContent = "This deletes every figure in your synced collection, on all your devices. Your account and anything else it holds (such as a dive log) stay.";
    setTimeout(() => {
      clearArmed = false;
      $("#aClear").textContent = "Delete synced collection";
    }, 6000);
    return;
  }
  clearArmed = false;
  try {
    await collection.clearCloud();
    $("#aErr2").textContent = "";
    $("#aClear").textContent = "Delete synced collection";
    toast("Synced collection deleted");
  } catch {
    $("#aErr2").textContent = "Couldn't delete it right now. Check your connection and try again.";
  }
});

collection.onChange(accountUI);
addEventListener("online", accountUI);
addEventListener("offline", accountUI);

initSync();
