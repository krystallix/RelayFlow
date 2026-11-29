export type ChangelogItemType = "added" | "fixed" | "improved";

export interface ChangelogItem {
  type: ChangelogItemType;
  en: string;
  id: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  title: {
    en: string;
    id: string;
  };
  items: ChangelogItem[];
}

export const CURRENT_CHANGELOG_VERSION = "1.3.0";
export const CHANGELOG_STORAGE_KEY = "relayflow_seen_changelog_version";

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: "1.3.0",
    date: "2026-11-29",
    title: {
      en: "Studio UI Redesign, Live Control Panel & Direct Wire Dragging",
      id: "Redesign UI Studio, Live Control Panel & Geser Kabel Langsung",
    },
    items: [
      {
        type: "added",
        en: "World-space Live Control Panel frame on the canvas (dashed border) displaying MCBs, switches, relay/timer coils, lamps, and motors (max 5 per row) with click-to-toggle simulation",
        id: "Live Control Panel ber-border putus-putus langsung di kanvas yang menampilkan MCB, switch, koil/relay, lampu, dan motor (maks. 5 per baris) dengan klik-toggle saat simulasi",
      },
      {
        type: "added",
        en: "CAD Status Footer bar with live cursor coordinates, grid/snap status, icon-only canvas controls (Zoom to Fit, Page View, Probe HUD, Mini-Map), and Zoom controls",
        id: "Status Footer CAD dengan koordinat kursor real-time, status grid/snap, kontrol kanvas icon-only (Zoom to Fit, Page View, Probe HUD, Mini-Map), serta kontrol Zoom",
      },
      {
        type: "added",
        en: "Direct perpendicular wire segment dragging (horizontal segments move up/down, vertical move left/right) while keeping endpoints bound",
        id: "Geser segmen kabel secara langsung (horizontal atas/bawah, vertikal kanan/kiri) dengan ujung kabel tetap terikat ke pin/sambungan",
      },
      {
        type: "improved",
        en: "Redesigned monochrome Top Navbar (File & Help menus, Open Project modal, removed legacy .smrl format) and clean monochrome What's New modal",
        id: "Redesign Top Navbar monochrome (menu File & Help, modal Open Project, penghapusan format legacy .smrl) serta modal What's New monochrome yang lebih bersih",
      },
      {
        type: "improved",
        en: "Standardized 3px symbol & minimum wire stroke weight, 13px default typography, stepper arrows with live render in View Preferences, and category-based default component orientations",
        id: "Standarisasi garis simbol & minimum kabel 3px, default teks 13px, tombol panah atas/bawah + live render di View Preferences, serta arah default komponen per kategori",
      },
      {
        type: "improved",
        en: "Categorized Telemetry (collapsed by default with bold comments), full BOM Summary details for all component types in ID (Comment) format, and Duplicate action in selection popovers",
        id: "Pengelompokan kategori Telemetri (default tertutup dengan komentar tebal), detail BOM Summary untuk semua komponen berformat ID (Comment), dan tombol Duplicate di popover seleksi",
      },
      {
        type: "fixed",
        en: "Wire-to-wire tap connections now attach at the exact clicked point, Ctrl+Scroll zoom steps smoothly across all mice, and port-aware component tags & wire labels no longer overlap",
        id: "Sambungan kabel ke tengah kabel kini menempel persis di titik klik, zoom Ctrl+Scroll lebih halus di semua mouse, serta penempatan tag komponen & label kabel tidak lagi saling menimpa",
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-24",
    title: {
      en: "Component Flip, Detailed BOM & Mobile Fixes",
      id: "Flip Komponen, Detail BOM & Perbaikan Mobile",
    },
    items: [
      {
        type: "added",
        en: "Horizontal & Vertical component flip with automatic port re-routing and upright symbol labels",
        id: "Fitur Flip Horizontal & Vertikal pada komponen dengan re-routing kabel otomatis dan label tetap tegak",
      },
      {
        type: "added",
        en: "Expandable BOM Summary breakdown showing Relay & Contactor contact specs (e.g. Relay 2 Contact — 1 NO 1 NC)",
        id: "Dropdown detail BOM Summary yang menampilkan jumlah kontak bantu Relay & Kontaktor (misal: Relay 2 Contact — 1 NO 1 NC)",
      },
      {
        type: "added",
        en: "Desktop Component Library sidebar toggle button and Ctrl/Cmd+B shortcut",
        id: "Tombol sembunyikan/tampilkan sidebar Library Komponen di desktop beserta shortcut Ctrl/Cmd+B",
      },
      {
        type: "added",
        en: "Strict View-Only share link mode (blocks Fork, Select/Copy/Paste, and raw .rflow export) with owner-only Open in Editor",
        id: "Mode View-Only ketat pada link share (blokir Fork, Select/Copy/Paste, dan export raw .rflow) serta tombol Buka di Editor khusus pemilik",
      },
      {
        type: "added",
        en: "Floating Wire Action Popover for quick wire deletion and path reset on mobile & desktop",
        id: "Floating Wire Action Popover untuk hapus kabel dan reset jalur dengan cepat di mobile & desktop",
      },
      {
        type: "improved",
        en: "Restored View Preferences trigger in navbar & mobile menu (wire width, label sizes, grid settings) and added outward port offset on motor symbols",
        id: "Mengembalikan tombol Preferensi Tampilan di navbar & menu mobile (ketebalan kabel, ukuran label, grid) serta menambahkan offset port pada simbol motor",
      },
      {
        type: "fixed",
        en: "Mobile dynamic viewport height (dvh) so bottom floating dock & sheet tabs are no longer covered by browser navbars",
        id: "Perbaikan tinggi viewport mobile (dvh) agar floating bar bawah & tab sheet tidak lagi tertutup navbar browser",
      },
      {
        type: "fixed",
        en: "Mobile wire corner dragging no longer overridden by canvas pan, and multi-select tap properly adds components without resetting",
        id: "Geser sudut kabel di mobile tidak lagi tertimpa pan kanvas, dan tap komponen di mode multi-select tidak lagi reset ke single-select",
      },
      {
        type: "fixed",
        en: "BOM classification accuracy for multi-pole power contactors vs. 1P/auxiliary contacts",
        id: "Perbaikan akurasi perhitungan BOM untuk power contactor multi-pole vs. kontak bantu / 1P",
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-22",
    title: {
      en: "Multi-Sheet Projects & 2D Wire Waypoints",
      id: "Multi-Sheet & Jalur Kabel 2D",
    },
    items: [
      {
        type: "added",
        en: "Multi-sheet tabs bar with drag-to-reorder, rename, duplicate, and editable Text symbol",
        id: "Bar tab Multi-Sheet dengan drag-reorder, ubah nama, duplikasi, serta simbol Teks yang dapat diedit",
      },
      {
        type: "added",
        en: "Mobile Multi-Select mode, 2D wire corner waypoint dragging, and U-bend creation on straight wires",
        id: "Mode Multi-Select mobile, geser sudut kabel 2D, dan pembuatan lekukan U otomatis pada kabel lurus",
      },
      {
        type: "improved",
        en: "Per-user persisted Grid preferences (Major/Sub-Grid) and blue neutral return wire visualization",
        id: "Penyimpanan preferensi Grid per akun (Grid Utama/Sub-Grid) dan warna biru untuk kabel netral saat simulasi",
      },
      {
        type: "fixed",
        en: "Inline text & comment edits now save reliably on blur before unmounting",
        id: "Edit teks & komentar inline kini tersimpan otomatis saat kehilangan fokus (blur)",
      },
    ],
  },
];

export function hasSeenCurrentChangelog(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(CHANGELOG_STORAGE_KEY) === CURRENT_CHANGELOG_VERSION;
  } catch {
    return true;
  }
}

export function markCurrentChangelogSeen(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CHANGELOG_STORAGE_KEY, CURRENT_CHANGELOG_VERSION);
  } catch {
    // Ignore storage quota or private mode errors
  }
}
