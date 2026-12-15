# Sign-in and sync for Minifig ID

Minifig ID uses the **same Firebase project as the Dive log** (`dive-log-a2aba`), so
one account works in both apps, and Google and email sign-in are already switched on.
Two things in the Firebase console make sync work:

## 1. Publish the updated database rules (required)

The rules now include a section that lets each signed-in person read and write
only their own collection (`users/<uid>/minifigs`).

1. Open <https://console.firebase.google.com>, then the `dive-log-a2aba` project.
2. **Build → Firestore Database → Rules**.
3. Replace everything with the contents of `dive-log/firestore.rules` from this
   repository, and click **Publish**.

Until this is done, signing in still works, but the app says *"Sync for Minifig ID
isn't switched on in the Firebase project yet"* and keeps figures on the device.

## 2. Check the website's address is authorized

**Build → Authentication → Settings → Authorized domains** must list the address the
app is served from, for example `cordillera-six.vercel.app`. If signing in to the
Dive log on that address already works, it's there. Otherwise, click **Add domain**
and add it.

## What people see

- **Sign in** at the top right: Continue with Google, or email and password with
  Create account, Sign in and Forgot password.
- After signing in on a device that already has figures in its collection, the app
  offers to add them to the account.
- **My collection** shows "Synced to your account" when signed in. It works offline
  and syncs when the connection returns.
- **Sign out** shows the figures saved on that device again. **Delete synced
  collection** removes every figure from the account. The account itself and the
  dive log stay; delete the account from the Dive log if you want it gone.
- The Claude API key is never synced: it stays on each device.

## Known limit

On iPhone and iPad, Google sign-in from the home-screen app can fail to return to
the app, depending on the iOS version. If that happens, use email and password there,
or sign in with Google in Safari.
