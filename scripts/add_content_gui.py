#!/usr/bin/env python3
"""Little GUI to add games reviews, origami and projects to the site.

Adds properly formatted entries to the js/data/*.js files so nothing
has to be edited by hand. Game images are copied into assets/images/Games;
origami photos are copied into assets/images/Origami_old, then converted
to AVIF by running scripts/optimize_origami_images.py.

Run:  python scripts/add_content_gui.py
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tkinter as tk
from datetime import date
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

REPO_ROOT = Path(__file__).resolve().parents[1]
GAMES_DATA = REPO_ROOT / "js" / "data" / "gamesData.js"
ORIGAMI_DATA = REPO_ROOT / "js" / "data" / "origamiData.js"
PROJECTS_DATA = REPO_ROOT / "js" / "data" / "projectsData.js"
GAMES_IMAGES_DIR = REPO_ROOT / "assets" / "images" / "Games"
ORIGAMI_ORIGINALS_DIR = REPO_ROOT / "assets" / "images" / "Origami_old"
ORIGAMI_IMAGES_DIR = REPO_ROOT / "assets" / "images" / "Origami-optimized"
OPTIMIZE_SCRIPT = Path(__file__).resolve().parent / "optimize_origami_images.py"


# ---------------------------------------------------------------- data files

def js_str(text: str, multiline: bool = False) -> str:
    """Escape a Python string into a double-quoted JS string literal."""
    text = text.replace("\\", "\\\\").replace('"', '\\"')
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\n", "<br>" if multiline else " ")
    return f'"{text.strip()}"'


def title_exists(data_file: Path, title: str) -> bool:
    return f'title: {js_str(title)}' in data_file.read_text(encoding="utf-8")


def prepend_game_entry(entry: str, year: str) -> None:
    """Games are newest-first: insert under the matching // year comment."""
    content = GAMES_DATA.read_text(encoding="utf-8")
    year_comment = re.search(rf"^\t// {year}\n", content, flags=re.M)
    if year_comment:
        insert_at = year_comment.end()
        content = content[:insert_at] + entry + "\n" + content[insert_at:]
    else:
        opening = re.search(r"const gamesData = \[\n", content)
        insert_at = opening.end()
        content = content[:insert_at] + f"\t// {year}\n{entry}\n\n" + content[insert_at:]
    GAMES_DATA.write_text(content, encoding="utf-8")


def prepend_origami_entry(entry: str) -> None:
    """Origami is newest-first: insert right after the array opening."""
    content = ORIGAMI_DATA.read_text(encoding="utf-8")
    opening = re.search(r"const origamiData = \[[^\n]*\n", content)
    insert_at = opening.end()
    ORIGAMI_DATA.write_text(content[:insert_at] + entry + ",\n" + content[insert_at:],
                            encoding="utf-8")


def append_entry(data_file: Path, entry: str) -> None:
    """Projects are oldest-first: append before the closing ];"""
    content = data_file.read_text(encoding="utf-8")
    closing = content.rfind("];")
    head = content[:closing].rstrip()
    if not head.endswith("}"):
        raise ValueError(f"Unexpected structure in {data_file.name}")
    data_file.write_text(head + ",\n" + entry + "\n];\n", encoding="utf-8")


def extract_values(data_file: Path, field: str) -> list[str]:
    """Collect existing values of a field, split on commas, for suggestions."""
    content = data_file.read_text(encoding="utf-8")
    values = set()
    for match in re.finditer(rf'{field}: "([^"]*)"', content):
        for value in match.group(1).split(","):
            if value.strip():
                values.add(value.strip())
    return sorted(values)


def next_origami_id() -> int:
    content = ORIGAMI_DATA.read_text(encoding="utf-8")
    ids = [int(m.group(1)) for m in re.finditer(r"id: (\d+)", content)]
    return max(ids, default=0) + 1


# ------------------------------------------------------------------- images

def copy_game_image(source: Path) -> str:
    """Copy the chosen image into assets/images/Games, return the site path."""
    GAMES_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^\w.\- ()]", "", source.name)
    stem, suffix = Path(name).stem, Path(name).suffix
    destination = GAMES_IMAGES_DIR / name
    counter = 2
    while destination.exists() and not destination.samefile(source):
        destination = GAMES_IMAGES_DIR / f"{stem}{counter}{suffix}"
        counter += 1
    if not destination.exists():
        shutil.copy2(source, destination)
    return f"../assets/images/Games/{destination.name}"


def stage_origami_images(sources: list[Path], title: str, progress) -> list[str]:
    """Copy originals into Origami_old, run the optimize script, return site paths."""
    ORIGAMI_ORIGINALS_DIR.mkdir(parents=True, exist_ok=True)
    base = "".join(word.capitalize() for word in re.findall(r"[A-Za-z0-9]+", title)) or "Origami"
    while any(ORIGAMI_ORIGINALS_DIR.glob(f"{base}*")) or any(ORIGAMI_IMAGES_DIR.glob(f"{base}*")):
        base += "New"

    progress(f"Copying {len(sources)} photo(s) to Origami_old…")
    stems = []
    for index, source in enumerate(sources, start=1):
        stem = base if len(sources) == 1 else f"{base} ({index})"
        shutil.copy2(source, ORIGAMI_ORIGINALS_DIR / f"{stem}{source.suffix.lower()}")
        stems.append(stem)

    progress("Optimizing photos (optimize_origami_images.py)…")
    result = subprocess.run(
        [sys.executable, str(OPTIMIZE_SCRIPT),
         "--input", str(ORIGAMI_ORIGINALS_DIR), "--output", str(ORIGAMI_IMAGES_DIR)],
        capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"optimize_origami_images.py failed:\n{result.stderr.strip()}")

    missing = [s for s in stems if not (ORIGAMI_IMAGES_DIR / f"{s}.avif").exists()]
    if missing:
        raise RuntimeError(f"Optimized images not found for: {', '.join(missing)}")
    return [f"../assets/images/Origami-optimized/{stem}.avif" for stem in stems]


# ---------------------------------------------------------------------- GUI

class LabeledEntry:
    def __init__(self, parent, row, label, width=52):
        ttk.Label(parent, text=label).grid(row=row, column=0, sticky="w", padx=8, pady=4)
        self.var = tk.StringVar()
        ttk.Entry(parent, textvariable=self.var, width=width).grid(
            row=row, column=1, columnspan=2, sticky="we", padx=8, pady=4)

    def get(self) -> str:
        return self.var.get().strip()

    def set(self, value: str) -> None:
        self.var.set(value)


class LabeledText:
    def __init__(self, parent, row, label, height=5):
        ttk.Label(parent, text=label).grid(row=row, column=0, sticky="nw", padx=8, pady=4)
        self.widget = tk.Text(parent, width=52, height=height, wrap="word")
        self.widget.grid(row=row, column=1, columnspan=2, sticky="we", padx=8, pady=4)

    def get(self) -> str:
        return self.widget.get("1.0", "end").strip()

    def clear(self) -> None:
        self.widget.delete("1.0", "end")


class SuggestionPicker:
    """Combobox of already-used values + button to add one to a target entry."""

    def __init__(self, parent, row, label, values, target: LabeledEntry):
        ttk.Label(parent, text=label).grid(row=row, column=0, sticky="w", padx=8, pady=4)
        self.var = tk.StringVar()
        self.target = target
        combo = ttk.Combobox(parent, textvariable=self.var, values=values, width=30)
        combo.grid(row=row, column=1, sticky="w", padx=8, pady=4)
        ttk.Button(parent, text="Add", command=self.add).grid(row=row, column=2, sticky="w")

    def add(self) -> None:
        value = self.var.get().strip()
        if not value:
            return
        current = [v.strip() for v in self.target.get().split(",") if v.strip()]
        if value not in current:
            current.append(value)
        self.target.set(",".join(current))


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Add content - bastianmuratory.github.io")
        self.resizable(False, False)

        notebook = ttk.Notebook(self)
        notebook.pack(fill="both", expand=True, padx=6, pady=6)
        self.game_tab(notebook)
        self.origami_tab(notebook)
        self.project_tab(notebook)

        self.status = tk.StringVar(value="Ready.")
        ttk.Label(self, textvariable=self.status, anchor="w").pack(fill="x", padx=10, pady=(0, 6))

    def set_status(self, text: str) -> None:
        self.status.set(text)
        self.update_idletasks()

    def confirm_and_write(self, entry: str, write, on_success) -> None:
        if not messagebox.askyesno("Confirm", f"Add this entry?\n\n{entry}"):
            return
        try:
            write()
        except Exception as error:
            messagebox.showerror("Error", f"Could not save the entry:\n{error}")
            self.set_status("Error while saving.")
            return
        on_success()
        self.set_status("Entry added. Refresh the page (Ctrl+F5) to see it, then commit when happy.")

    # ------------------------------------------------------------ games tab

    def game_tab(self, notebook) -> None:
        tab = ttk.Frame(notebook)
        notebook.add(tab, text="Game review")
        tab.columnconfigure(1, weight=1)

        self.game_title = LabeledEntry(tab, 0, "Title *")
        ttk.Label(tab, text="Rating *").grid(row=1, column=0, sticky="w", padx=8, pady=4)
        self.game_rating = tk.StringVar(value="3")
        ttk.Spinbox(tab, from_=1, to=5, increment=0.5, textvariable=self.game_rating,
                    width=6, state="readonly").grid(row=1, column=1, sticky="w", padx=8)

        ttk.Label(tab, text="Year / Month *").grid(row=2, column=0, sticky="w", padx=8, pady=4)
        year_month = ttk.Frame(tab)
        year_month.grid(row=2, column=1, sticky="w", padx=8)
        self.game_year = tk.StringVar(value=str(date.today().year))
        self.game_month = tk.StringVar(value=str(date.today().month))
        ttk.Spinbox(year_month, from_=2000, to=2100, textvariable=self.game_year,
                    width=6).pack(side="left")
        ttk.Combobox(year_month, textvariable=self.game_month, width=4, state="readonly",
                     values=[""] + [str(m) for m in range(1, 13)]).pack(side="left", padx=(8, 0))

        self.game_genres = LabeledEntry(tab, 3, "Genres * (comma separated)")
        SuggestionPicker(tab, 4, "Existing genres", extract_values(GAMES_DATA, "genres"),
                         self.game_genres)
        self.game_description = LabeledText(tab, 5, "Review")

        ttk.Label(tab, text="Image").grid(row=6, column=0, sticky="w", padx=8, pady=4)
        self.game_image = tk.StringVar()
        ttk.Label(tab, textvariable=self.game_image, width=40).grid(row=6, column=1, sticky="w", padx=8)
        ttk.Button(tab, text="Choose…", command=self.pick_game_image).grid(row=6, column=2, sticky="w")
        self.game_square = tk.BooleanVar()
        ttk.Checkbutton(tab, text="Square image (shown smaller, centered)",
                        variable=self.game_square).grid(row=7, column=1, sticky="w", padx=8)
        self.game_replayed = tk.BooleanVar()
        ttk.Checkbutton(tab, text="Replayed (adds the \u201cReplayed\u201d sticker on the card)",
                        variable=self.game_replayed).grid(row=8, column=1, sticky="w", padx=8)

        ttk.Button(tab, text="Add game review", command=self.save_game).grid(
            row=9, column=1, pady=10)

    def pick_game_image(self) -> None:
        chosen = filedialog.askopenfilename(
            title="Choose the game image",
            filetypes=[("Images", "*.jpg *.jpeg *.png *.webp *.avif *.gif"), ("All files", "*.*")])
        if chosen:
            self.game_image.set(chosen)

    def save_game(self) -> None:
        title = self.game_title.get()
        genres = ",".join(g.strip() for g in self.game_genres.get().split(",") if g.strip())
        year = self.game_year.get().strip()
        if not title or not genres or not year.isdigit():
            messagebox.showwarning("Missing info", "Title, genres and a valid year are required.")
            return
        if title_exists(GAMES_DATA, title) and not messagebox.askyesno(
                "Duplicate?", f'"{title}" already exists in gamesData.js. Add anyway?'):
            return

        rating = self.game_rating.get().rstrip("0").rstrip(".")
        fields = [
            f"title: {js_str(title)}",
            f"rating: {js_str(rating)}",
            f"date: {js_str(year)}",
            f"month: {js_str(self.game_month.get())}",
            f"genres: {js_str(genres)}",
        ]
        if self.game_replayed.get():
            fields.append("replayed: true")
        fields.append(
            f"description: {js_str(self.game_description.get(), multiline=True)}")
        if self.game_image.get():
            self.set_status("Copying image…")
            fields.append(f"image: {js_str(copy_game_image(Path(self.game_image.get())))}")
            if self.game_square.get():
                fields.append("squareImage: true")
        entry = "\t{ " + ", ".join(fields) + " },"

        def clear():
            self.game_title.set("")
            self.game_genres.set("")
            self.game_description.clear()
            self.game_image.set("")
            self.game_square.set(False)
            self.game_replayed.set(False)

        self.confirm_and_write(entry, lambda: prepend_game_entry(entry, year), clear)

    # ---------------------------------------------------------- origami tab

    def origami_tab(self, notebook) -> None:
        tab = ttk.Frame(notebook)
        notebook.add(tab, text="Origami")
        tab.columnconfigure(1, weight=1)

        self.origami_title = LabeledEntry(tab, 0, "Title *")
        ttk.Label(tab, text="Artist *").grid(row=1, column=0, sticky="w", padx=8, pady=4)
        self.origami_artist = tk.StringVar()
        ttk.Combobox(tab, textvariable=self.origami_artist, width=40,
                     values=extract_values(ORIGAMI_DATA, "artist")).grid(
            row=1, column=1, columnspan=2, sticky="w", padx=8, pady=4)
        self.origami_description = LabeledText(tab, 2, "Description")

        ttk.Label(tab, text="Photos *").grid(row=3, column=0, sticky="w", padx=8, pady=4)
        self.origami_photos: list[Path] = []
        self.origami_photos_label = tk.StringVar(value="No photo selected")
        ttk.Label(tab, textvariable=self.origami_photos_label, width=40).grid(
            row=3, column=1, sticky="w", padx=8)
        ttk.Button(tab, text="Choose…", command=self.pick_origami_photos).grid(
            row=3, column=2, sticky="w")
        ttk.Label(tab, foreground="#666",
                  text="Photos are copied to Origami_old, then optimized to AVIF automatically.").grid(
            row=4, column=1, sticky="w", padx=8)

        ttk.Button(tab, text="Add origami", command=self.save_origami).grid(row=5, column=1, pady=10)

    def pick_origami_photos(self) -> None:
        chosen = filedialog.askopenfilenames(
            title="Choose the origami photos (first one = cover)",
            filetypes=[("Images", "*.jpg *.jpeg *.png *.webp *.avif *.gif"), ("All files", "*.*")])
        if chosen:
            self.origami_photos = [Path(p) for p in chosen]
            self.origami_photos_label.set(f"{len(chosen)} photo(s) selected")

    def save_origami(self) -> None:
        title = self.origami_title.get()
        artist = self.origami_artist.get().strip() or "Please contact me if you know the author!"
        if not title or not self.origami_photos:
            messagebox.showwarning("Missing info", "Title and at least one photo are required.")
            return
        if title_exists(ORIGAMI_DATA, title) and not messagebox.askyesno(
                "Duplicate?", f'"{title}" already exists in origamiData.js. Add anyway?'):
            return

        try:
            paths = stage_origami_images(self.origami_photos, title, self.set_status)
        except Exception as error:
            messagebox.showerror("Error", f"Could not prepare the photos:\n{error}")
            self.set_status("Ready.")
            return

        images = ", ".join(js_str(p) for p in paths)
        entry = (
            "  {\n"
            f"    id: {next_origami_id()},\n"
            f"    title: {js_str(title)},\n"
            f"    artist: {js_str(artist)},\n"
            f"    description: {js_str(self.origami_description.get(), multiline=True)},\n"
            f"    images: [{images}]\n"
            "  }"
        )

        def clear():
            self.origami_title.set("")
            self.origami_artist.set("")
            self.origami_description.clear()
            self.origami_photos = []
            self.origami_photos_label.set("No photo selected")

        self.confirm_and_write(entry, lambda: prepend_origami_entry(entry), clear)

    # ---------------------------------------------------------- project tab

    def project_tab(self, notebook) -> None:
        tab = ttk.Frame(notebook)
        notebook.add(tab, text="Project")
        tab.columnconfigure(1, weight=1)

        self.project_title = LabeledEntry(tab, 0, "Title *")
        self.project_period = LabeledEntry(tab, 1, "Period * (e.g. 2024 - 2025)", width=20)
        self.project_period.set(str(date.today().year))

        ttk.Label(tab, text="Type *").grid(row=2, column=0, sticky="w", padx=8, pady=4)
        self.project_type = tk.StringVar(value="personal")
        ttk.Combobox(tab, textvariable=self.project_type, state="readonly", width=15,
                     values=["professional", "personal", "academic"]).grid(
            row=2, column=1, sticky="w", padx=8, pady=4)

        self.project_tags = LabeledEntry(tab, 3, "Tags * (comma separated)")
        SuggestionPicker(tab, 4, "Existing tags", extract_values(PROJECTS_DATA, "tags"),
                         self.project_tags)
        self.project_description = LabeledText(tab, 5, "Description")

        ttk.Button(tab, text="Add project", command=self.save_project).grid(row=6, column=1, pady=10)

    def save_project(self) -> None:
        title = self.project_title.get()
        tags = ",".join(t.strip() for t in self.project_tags.get().split(",") if t.strip())
        if not title or not tags or not self.project_period.get():
            messagebox.showwarning("Missing info", "Title, period and tags are required.")
            return
        if title_exists(PROJECTS_DATA, title) and not messagebox.askyesno(
                "Duplicate?", f'"{title}" already exists in projectsData.js. Add anyway?'):
            return

        entry = (
            "  {\n"
            f"    title: {js_str(title)},\n"
            f"    period: {js_str(self.project_period.get())},\n"
            f"    type: {js_str(self.project_type.get())},\n"
            f"    description: {js_str(self.project_description.get(), multiline=True)},\n"
            f"    tags: {js_str(tags)},\n"
            '    image: ""\n'
            "  }"
        )

        def clear():
            self.project_title.set("")
            self.project_tags.set("")
            self.project_description.clear()

        self.confirm_and_write(entry, lambda: append_entry(PROJECTS_DATA, entry), clear)


if __name__ == "__main__":
    App().mainloop()
