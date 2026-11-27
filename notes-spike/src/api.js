export async function fetchNotes() {
    const res = await fetch("/api/notes");
    if (!res.ok) throw new Error("Could not load notes");
    return res.json();
}

export async function pushNote(note) {
    const res = await fetch(`/api/notes/${note.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(note)
    });
    if (!res.ok) throw new Error("Could not save note");
}

export async function fetchMeta() {
    const res = await fetch("/api/meta");
    if (!res.ok) throw new Error("Could not load meta");
    return res.json();
}

export async function pushMeta(meta) {
    const res = await fetch(`/api/meta`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(meta)
    });
    if (!res.ok) throw new Error("Could not save meta");
}