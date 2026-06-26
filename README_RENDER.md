# Render Web Service Setup

This app can run on Render as a Node Web Service. Use a Web Service, not a Static Site, because the app has a small API for shared tournaments, reservations, and receipt storage.

## Before You Deploy

Push this project to a GitHub repository. Render deploys from GitHub, GitLab, Bitbucket, a public Git URL, or a Docker image.

## Create the Render Service

1. In Render, choose **New** -> **Web Service**.
2. Connect the GitHub repository for this project.
3. Use these settings:

```text
Language: Node
Build Command: npm install
Start Command: npm start
```

Render provides the `PORT` environment variable automatically. The app's server already uses it.

## Add Persistent Storage

Render service files are otherwise temporary. To keep shared reservations and receipt uploads after deploys/restarts, add a Persistent Disk.

In the Web Service setup, open **Advanced** and add:

```text
Disk Mount Path: /opt/render/project/src/storage
Disk Size: 1 GB or larger
```

Add this environment variable:

```text
DATA_DIR=/opt/render/project/src/storage/data
```

The server will store shared data here:

```text
/opt/render/project/src/storage/data/travel-data.json
/opt/render/project/src/storage/data/receipts.json
/opt/render/project/src/storage/data/receipt-files/
```

## Deploy

Click **Create Web Service**. When the deploy finishes, Render gives you a public URL like:

```text
https://your-service-name.onrender.com
```

Open that URL from any browser. Everyone using that Render URL will share the same server-side data.

## Important Security Note

This app currently has no login. Anyone with the Render URL can view and edit the travel information. Before sharing the URL widely, add authentication or restrict access.
