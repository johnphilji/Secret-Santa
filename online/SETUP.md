# Putting Cousins' Secret Santa online

The site runs on Firebase, Google's hosting and database service. The free Spark plan is plenty for a family game and needs no card.

## Once, in the browser

1. Go to https://console.firebase.google.com, sign in, and create a project. You can turn Google Analytics off.
2. Open **Authentication**, press **Get started**, choose **Google**, turn it on, pick your support email and save.
3. Open **Firestore Database**, press **Create database**, choose a location near you and **production mode**.
4. Open **Project settings** (the gear), and under **Your apps** press the web icon `</>`. Give it any name and tick **Also set up Firebase Hosting**. Skip the remaining screens.
5. Note the **Project ID** shown in Project settings.

## Put the files online

Run these in the `online` folder, with your own project ID:

    npx firebase-tools login
    npx firebase-tools deploy --project YOUR-PROJECT-ID

The site is then at `https://YOUR-PROJECT-ID.firebaseapp.com`.

## Start the game

Open the site **before you share it** and press **I am the host**. The first person to press it is the host.
Add the houses, join as a player yourself, and share the invite link.

## Who can see what

- Each player can read only the name they drew. The database refuses everyone else, including the host.
- The owner of the Firebase project could still look in the database through the Firebase console. Don't open `assignments` there.
- Players see each other's chosen name and Google account name, never the email.

## After Christmas

Delete the Firebase project from Project settings to erase everything.
