# Encrypted Notes – Prototype (Technical Spike)
 
A prototype of an end-to-end encrypted, offline-capable note-taking web app, built as a technical spike for my final year project at TU Dublin.
 
Notes are encrypted **in the browser** before they are stored or sent anywhere. The server and database only ever hold unreadable ciphertext, so they cannot read users' notes.
 
> **Status:** prototype for testing the riskiest parts of the design (client-side encryption, local storage and multi-device sync). It is **not** production-ready. See [Known limitations](#known-limitations).
 
---
 
## Features
 
- **Client-side encryption**: a key is derived from the user's password with **Argon2id**, and each note is encrypted with **AES-256-GCM** using the browser's Web Crypto API.
- **Encrypted local storage**: notes are saved in **IndexedDB**, so they survive a page refresh and are available offline.
- **Password check**: a stored *verifier* detects a wrong password immediately on unlock.
- **Lock**: clears the key and all decrypted notes from memory.
- **Multi-device sync**: encrypted notes sync between devices through a Node.js API and MongoDB.
- **Offline support**: notes saved without a connection are marked as unsynced and uploaded at the next sync.
- **Safe new-device setup**: a new device that is offline cannot create a second, conflicting account.
- **Tamper-evident**: a note that fails to decrypt (e.g. if modified on the server) is shown as an error without blocking the user's other notes.
---
 
## How it works
 
```
   Device A (browser)                    Your PC
 ┌────────────────────┐   HTTP/JSON   ┌──────────────┐          ┌──────────┐
 │ React + IndexedDB  │ ────────────► │ Node.js API  │ ───────► │ MongoDB  │
 │ encrypts/decrypts  │ ◄──────────── │ (Express)    │ ◄─────── │          │
 └────────────────────┘               └──────────────┘          └──────────┘
   Device B (browser) ──── same ────►   only ever sees
                                        iv + ciphertext
```
 
**Encryption flow**
 
```
password + salt ──Argon2id──► key ──AES-GCM + random IV──► ciphertext
```
 
- The **salt** is created once per account and reused, so the same password always gives the same key. It is not secret and is stored on the server so new devices can derive the key.
- A new random **IV** is generated for every encryption and stored with each note.
- The **password and key are never stored or sent**. The key exists only in memory while the app is unlocked.
**Sync** uses a *push-then-pull* approach:
 
1. **Push** every local note marked `synced: false` to the server, then mark it as synced.
2. **Pull** all notes from the server and keep any that are new, or newer than the local copy (*last-write-wins* by `updatedAt`).
---
 
## Tech stack
 
| Part | Technology |
|---|---|
| Front end | React, Vite |
| Key derivation | Argon2id via [`hash-wasm`](https://github.com/Daninet/hash-wasm) (Web Crypto does not provide Argon2id) |
| Encryption | AES-256-GCM via the Web Crypto API |
| Local storage | IndexedDB via [`idb`](https://github.com/jakearchibald/idb) |
| Dev HTTPS | `@vitejs/plugin-basic-ssl` |
| API | Node.js, Express 5 |
| Database | MongoDB (local Community Server for development) |
 
**Argon2id parameters:** 64 MiB memory, 3 iterations, parallelism 1, 32-byte output.
 
---
 
## Project structure
 
```
notes-spike/                React app
├── vite.config.js          HTTPS plugin + proxy (/api → http://localhost:3001)
└── src/
    ├── main.jsx            App entry point
    ├── App.jsx             UI: create/unlock screen, notes list, save, lock
    ├── crypto.js           Argon2id key derivation, AES-GCM encrypt/decrypt, Base64 helpers
    ├── db.js               IndexedDB: "meta" store (salt, verifier) and "notes" store
    ├── api.js              fetch calls to the server API
    └── sync.js             Push-then-pull sync logic
 
notes-server/               Node.js API
├── package.json            "dev" script runs server.js with --watch
└── server.js               Express endpoints + MongoDB connection
```
 
---
 
## Prerequisites
 
- **Node.js** (LTS version), which includes npm
- **MongoDB Community Server**, installed as a service (MongoDB Compass is recommended for viewing data)
- A modern browser (Chrome, Edge, Firefox or Safari)
---
 
## Getting started
 
### 1. Start MongoDB
 
If MongoDB was installed as a Windows service, it is already running. You can check by connecting with MongoDB Compass to `mongodb://localhost:27017`.
 
### 2. Start the API server
 
```
cd notes-server
npm install
npm run dev
```
 
You should see:
 
```
Connected to MongoDB
API running on http://localhost:3001
```
 
### 3. Start the React app (in a second terminal)
 
```
cd notes-spike
npm install
npm run dev
```
 
Open **https://localhost:5173**. Your browser will warn about the self-signed development certificate: choose **Advanced → Proceed**.
 
> HTTPS is required because browsers only allow the Web Crypto API on secure pages.
 
---
 
## Using the app
 
1. On first visit, choose a password and click **Create**.
2. Write a note and click **Save note**. The message shows whether it synced or was saved on the device only.
3. Click **Lock** to clear the key and notes from memory. Enter your password to unlock again.
### Simulating a second device
 
Open the app in an **incognito / InPrivate window**. It has its own empty IndexedDB, so it behaves like a separate device: it fetches the account from the server, shows **Unlock your notes**, and pulls the notes once unlocked.
 
### Testing on a phone
 
1. Run the React app with `npm run dev -- --host` and note the **Network** address it prints.
2. Connect your phone to the **same Wi-Fi** as your PC and open that address, including `https://` and `:5173`.
3. Accept the certificate warning.
The phone only needs to reach Vite: the proxy forwards `/api` requests to the API server on your PC.
 
---
 
## Verifying the encryption
 
- **Browser:** F12 → **Application** → **IndexedDB** → `notes-spike` → `notes`. Records contain only `id`, `updatedAt`, `synced`, `iv` and `ciphertext`.
- **Database:** in MongoDB Compass, open `notes_spike` → `notes`. Only `id`, `iv`, `ciphertext` and `updatedAt` are stored. No note text appears anywhere.
### Resetting
 
- **Browser:** F12 → **Application** → **Storage** → **Clear site data**
- **Database:** in Compass, drop the `notes_spike` database
Clear **both** before starting a fresh test, so all data uses the same account and key.
 
---
 
## API endpoints
 
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/notes` | Returns all encrypted notes |
| `PUT` | `/api/notes/:id` | Creates or replaces one encrypted note (upsert). Body: `{ iv, ciphertext, updatedAt }` |
| `GET` | `/api/meta` | Returns the account's `{ salt, verifier }`, or `null` if no account exists |
| `PUT` | `/api/meta` | Saves `{ salt, verifier }`. Only the **first** write is kept (`$setOnInsert`), so the salt can never be overwritten |
 
All writes are validated and return `400` if the body is invalid. Note IDs are generated on the client (`crypto.randomUUID()`), so repeating a `PUT` never creates duplicates.
 
---
 
## Data model
 
**IndexedDB (`notes-spike`)**
 
| Store | Key | Contents |
|---|---|---|
| `meta` | `"salt"`, `"verifier"` | Salt (raw bytes); verifier (`{ iv, ciphertext }` of a known value) |
| `notes` | `id` | `{ id, updatedAt, synced, iv, ciphertext }` |
 
**MongoDB (`notes_spike`)**
 
| Collection | Contents |
|---|---|
| `meta` | One document, `_id: "account"`: `{ salt (Base64), verifier }` |
| `notes` | `{ id, iv, ciphertext, updatedAt }` |
 
---
 
## Known limitations
 
This is a spike, so several things are deliberately left out:
 
- **No authentication.** Anyone who can reach the API can download (but not read) the encrypted notes, or overwrite them. User accounts are needed before deployment.
- **Single account.** The server stores one account only.
- **Last-write-wins sync.** If the same note were edited on two devices while offline, one edit would be lost. The server also overwrites without checking timestamps. Automerge (a CRDT) will be tested to merge edits instead.
- **No editing or deleting** notes yet. Every save creates a new note.
- **No live updates.** Notes from other devices appear only when you unlock or save.
- **Metadata is visible to the server.** The number of notes and their edit times are not hidden.
- **Key derivation runs on the main thread,** so the page briefly freezes during unlock. A Web Worker would fix this.
- **Local development only.** The connection string is hard-coded. Deployment will move it to an environment variable and use Azure DocumentDB (formerly Azure Cosmos DB for MongoDB vCore).
---
 
## Troubleshooting
 
| Problem | Likely cause / fix |
|---|---|
| Blank page | Compile error. Check the Vite terminal and the browser console (F12) |
| `https://localhost:5173/api/notes` doesn't return JSON | Proxy missing from `vite.config.js`, or Vite not restarted after editing it |
| "Connection refused" connecting to MongoDB | Use `127.0.0.1` rather than `localhost` in the connection string |
| "You're offline…" on a new device | The API server isn't running, or isn't reachable through the proxy |
| Unlock fails or a note shows "Error decrypting note" | Leftover data encrypted with a different key. Reset both browser and database |
| Phone can't load the page | Check both devices are on the same Wi-Fi, the Windows network is set to **Private**, and Node.js is allowed through the firewall. College Wi-Fi often blocks device-to-device connections, so try a hotspot |
 
---
 
## Next steps
 
- Automerge spike: merging concurrent edits on the client, with encrypted data
- User accounts and authentication
- Account recovery designs
- Note sharing with a plain-language "who can see this" view
- PWA installation and offline caching
- Deployment to Azure
