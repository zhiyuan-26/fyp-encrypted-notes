import { getAllNotes, saveNote } from "./db";
import { fetchNotes, pushNote } from "./api";


export async function syncNotes() {
    const localNotes = await getAllNotes();
    const localById = new Map(localNotes.map((n) => [n.id, n]));
    
    // Only mark as synced after the server accepts it
    // If pushNote throws (e.g. offline), the note stays unsynced and is retried next time
    for (const note of localNotes) {
        if (!note.synced) {
            await pushNote(note);
            const updated = { ...note, synced: true };
            await saveNote(updated);
        }
    }
    
    const serverNotes = await fetchNotes();
    
    // Take server notes that are not saved locally or notes with a newer copy
    // Last-write-wins: the newest updatedAt replaces the whole note
    for (const note of serverNotes) {
        const found = localById.get(note.id);
        if (!found || found.updatedAt < note.updatedAt) {
            const updated = { ...note, synced: true };
            await saveNote(updated);
        }
    }
}