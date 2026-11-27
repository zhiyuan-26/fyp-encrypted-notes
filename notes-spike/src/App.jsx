// npm run dev -- --host
import { useState, useEffect } from "react";
import { newSalt, deriveKey, decryptText, encryptText, fromBase64, toBase64 } from "./crypto";
import { getMeta, setMeta, saveNote, getAllNotes } from "./db";
import { fetchMeta, pushMeta } from "./api";
import { syncNotes } from "./sync";

const pageStyle = { maxWidth: 600, margin: "40px auto", fontFamily: "sans-serif"};

function App() {
  const [status, setStatus] = useState("loading");
  const [key, setKey] = useState(null);
  const [password, setPassword] = useState("");
  const [isNewUser, setIsNewUser] = useState(false);
  const [notes, setNotes] = useState([]);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function loadMeta() {
      const salt = await getMeta("salt");
      if (salt) {
        setIsNewUser(false);
        setStatus("ready");
        return;
      } 
      
      try {
        const meta = await fetchMeta();
        if (meta) {
          await setMeta("salt", fromBase64(meta.salt));
          await setMeta("verifier", meta.verifier);
          setIsNewUser(false);
        } else {
          setIsNewUser(true);
        }
        setStatus("ready");
      } catch {
        setStatus("error");
        setMessage("You're offline. Connect to the internet to set up this device.");
      }
    }

    loadMeta();
  }, []);

  async function handleUnlock() {
    setBusy(true);
    setMessage("");
    try {
      // Get the salt or create one for a new user
      let salt = await getMeta("salt");
      if (!salt) {
        salt = newSalt();
        await setMeta("salt", salt);
      }

      // Derive the key
      const k = await deriveKey(password, salt);

      // Check the password with the verifier
      const verifier = await getMeta("verifier");
      if (!verifier) {
        await setMeta("verifier", await encryptText(k, "ok"));
      } else {
        try {
          await decryptText(k, verifier);
        } catch {
          setMessage("Wrong password.");
          return;
        }
      }

      // Sync with the server
      try {
        const result = await fetchMeta();
        
        if (!result) {
          const meta = { salt: toBase64(salt), verifier: await getMeta("verifier") };
          await pushMeta(meta);
        }
        await syncNotes();
      } catch {
        setMessage("Offline: showing notes saved on this device.");
      }

      // Load and decrypt all notes
      const stored = await getAllNotes();
      const decrypted = await Promise.all(
        stored.map(async (n) => {
          try {
            const text = await decryptText(k, n);
            return { id: n.id, updatedAt: n.updatedAt, text };
          } catch {
            return { id: n.id, updatedAt: n.updatedAt, text: "Error decrypting note" };
          }
        })
      );

      // Unlock
      setIsNewUser(false);
      setNotes(decrypted);
      setKey(k);
      setPassword("");
    } catch (error) {
      console.error("Unlock failed:", error);
      setMessage("Unlock failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    setMessage("");
    
    const enc = await encryptText(key, draft);
    const note = { 
      id: crypto.randomUUID(), 
      updatedAt: Date.now(), 
      synced: false,
      ...enc 
    };
    await saveNote(note);
    setNotes([...notes, { 
      id: note.id, 
      updatedAt: note.updatedAt, 
      text: draft,
    }]);
    setDraft("");
    
    try {
      await syncNotes();
      setMessage("Successfully synced.");
    } catch {
      setMessage("Saved on this device. Will sync when online.");
    }
    setBusy(false);
  }
  
  function handleLock() {
    setNotes([]);
    setMessage("");
    setKey(null);
  }

  // Locked screen
  if (!key) {
    if (status === "loading") return <p>Loading...</p>;
    if (status === "error") {
      return (
        <main style={pageStyle}>
          <p>{message}</p>
        </main>
      );
    }
    return (
      <main style={pageStyle}>
        <h1>{isNewUser ? "Create a password" : "Unlock your notes"}</h1>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />{" "}
        <button onClick={handleUnlock} disabled={busy || !password}>
          {isNewUser ? "Create" : "Unlock"}
        </button>
        <p>{busy ? "Working..." : message}</p>
      </main>
    );
  }
  
  // Unlock screen
  return (
    <main style={pageStyle}>
      <h1>My notes</h1>
      <button onClick={handleLock}>Lock</button>
      <ul>
        {notes.map((n) => (
          <li key={n.id}>{n.text}</li>
        ))}
      </ul>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} style={{ width: "100%"}} />
      <button onClick={handleSave} disabled={!draft.trim()}>
        Save note
      </button>
      <p>{busy ? "Working..." : message}</p>
    </main>
  );
}

export default App;