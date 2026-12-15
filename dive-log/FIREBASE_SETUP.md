# Turning on sign-in and sync

The dive log works without this: each device keeps its own dives. These steps add
accounts (Google, or email and password) and keep every signed-in diver's log in
sync across their phones and computers. It takes about 10 minutes and uses
Firebase's free plan.

The website copy must be online first (GitHub Pages: Settings → Pages, branch
`claude/confident-babbage-0voruc`, folder `/ (root)`).

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Create a project** (or **Add project**), name it, for example `dive-log`.
   Google Analytics is not needed; you can switch it off.

## 2. Register the web app and copy its settings

1. On the project's overview page, click the **Web** icon (`</>`) to add an app.
2. Give it a nickname such as `Dive log`. Leave Firebase Hosting unticked.
3. Firebase shows a `firebaseConfig = { ... }` block. Copy everything between the
   braces.
4. Open `dive-log/firebase-config.js` and replace `null` with that block, so it reads
   `window.DIVELOG_FIREBASE = { apiKey: "...", authDomain: "...", ... };`
   (Or paste the block to Claude and it will do this for you.)

These values name your project; they are not passwords, and it is normal for them
to be in a public website. What protects the dives is step 5.

## 3. Switch on the sign-in methods

1. In the left menu: **Build → Authentication → Get started**.
2. On the **Sign-in method** tab, enable **Google** (choose a support email) and
   **Email/Password**.

## 4. Allow your website's address

1. Still in Authentication, open **Settings → Authorized domains**.
2. Click **Add domain** and enter `kverfla.github.io`.

Without this, sign-in on the website stops with "This website isn't on the
Firebase project's authorized domains".

## 5. Create the database and lock it down

1. **Build → Firestore Database → Create database**.
2. Pick a location near your divers (for Florida, a US location such as `nam5` or
   `us-east1`). It can't be changed later.
3. Start in **production mode**.
4. Open the **Rules** tab, replace everything with the contents of
   `dive-log/firestore.rules`, and click **Publish**.

The rules let each signed-in person read and change only their own dives and dive photos.
If you set up sync before dive photos were added, publish the rules again so photos can sync.

## 6. Publish

Commit the updated `firebase-config.js` to the branch GitHub Pages serves. A minute
later, a **Sign in** button appears at the top of the dive log.

## Optional: limit the key to your site

In the Google Cloud console (APIs & Services → Credentials), open the "Browser key"
Firebase created and restrict it to HTTP referrers `https://kverfla.github.io/*`.

## What divers see

- **Sign in** at the top of the page: Continue with Google, or email and password
  with Create account, Sign in and Forgot password.
- After signing in for the first time on a device that already has dives, the app
  offers to add those dives to the account.
- The log works offline once signed in; changes sync when the connection returns.
- **Sign out** shows the dives saved on that device again. **Delete account**
  removes the account and every synced dive.

## Cost

Firebase's free Spark plan has daily limits (about tens of thousands of database
reads and writes a day, and 1 GB of storage). A dive log for you and a group of
friends should stay well inside them. Check the current limits on Firebase's
pricing page before inviting a large group.

## Known limits

- On iPhone, Google sign-in from the home-screen app can fail to return to the app,
  depending on the iOS version. If that happens, use email and password there, or
  sign in with Google in Safari.
- The claude.ai version of the app keeps using your Claude account for storage and
  doesn't show this sign-in.
