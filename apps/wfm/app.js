/* Wycombe FM Cleaning Reports — the real app (compiled from the live build), running in portfolio demo mode:
   Google Drive sync is switched off and nothing leaves this browser. */
/* ════════════════════════════════════════════════════════════════════════════
   WYCOMBE FM REPORTS — Production App v1.2
   ════════════════════════════════════════════════════════════════════════════
   Architecture:
   - React 18 (UMD) with Babel in-browser (cached by service worker)
   - IndexedDB for photo storage (unlimited)
   - localStorage for report metadata (fast list access)
   - jsPDF + autotable for PDF generation
   - Native Share API for share sheet integration
   - Offline-first via service worker
   ═════════════════════════════════════════════════════════════════════════ */

const {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback
} = React;

/* ════════════════════════════════════════════════════════════════════════════
   CONSTANTS
   ═════════════════════════════════════════════════════════════════════════ */
const STORAGE = {
  REPORTS: 'wfm_reports_v2',
  CUSTOMERS: 'wfm_customers_v2',
  SETTINGS: 'wfm_settings_v2',
  COUNTER: 'wfm_counter_v2',
  INSTALL_DISMISSED: 'wfm_install_dismissed'
};
const DEFAULT_SETTINGS = {
  companyName: 'Wycombe Facilities Management Ltd',
  companyShort: 'Wycombe FM',
  companyAddress: 'High Wycombe, Buckinghamshire, UK',
  companyTel: '07391 559358',
  companyEmail: 'info@wycombefm.co.uk',
  companyWebsite: 'wycombefm.co.uk',
  defaultEngineer: '',
  haptics: true,
  gpsCapture: false,
  googleClientId: '61731569751-dqrcs8liiaj60brg8i5rmran1ento6re.apps.googleusercontent.com',
  driveAutoUpload: true
};
const REPORT_TYPES = {
  ductwork_pcr: {
    label: 'Ductwork Post Clean Report',
    short: 'Ductwork PCR',
    code: 'DPCR',
    accent: '#0b2545',
    iconKey: 'duct',
    description: 'TR19 grease compliance • full duct system'
  },
  canopy_clean: {
    label: 'Canopy & Filter Clean Report',
    short: 'Canopy Clean',
    code: 'CCR',
    accent: '#13315c',
    iconKey: 'canopy',
    description: 'Extract canopy, filters, and plenum'
  },
  kitchen_deep: {
    label: 'Kitchen Deep Clean Report',
    short: 'Kitchen Deep Clean',
    code: 'KDC',
    accent: '#1f7a4d',
    iconKey: 'kitchen',
    description: 'Full kitchen environment deep clean'
  },
  kitchen_inspection: {
    label: 'Kitchen Extraction Inspection (T9)',
    short: 'Extract Inspection',
    code: 'KEI',
    accent: '#7a4d1f',
    iconKey: 'search',
    description: 'TR19 grease condition survey & recommendations'
  },
  cleaning_audit: {
    label: 'General Cleaning Audit',
    short: 'Cleaning Audit',
    code: 'GCA',
    accent: '#5a3e85',
    iconKey: 'check-circle',
    description: 'BICSc-style scored cleanliness audit'
  }
};

/* Areas scored in a General Cleaning Audit (BICSc-style, UK office-focused) */
const AUDIT_AREAS = [{
  key: 'reception',
  label: 'Reception & Entrance'
}, {
  key: 'offices',
  label: 'Open-Plan Offices & Desks'
}, {
  key: 'meeting',
  label: 'Meeting & Conference Rooms'
}, {
  key: 'kitchen',
  label: 'Kitchen / Tea Points'
}, {
  key: 'toilets',
  label: 'Toilets & Washrooms'
}, {
  key: 'breakout',
  label: 'Breakout / Canteen Areas'
}, {
  key: 'lifts',
  label: 'Lifts & Stairwells'
}, {
  key: 'corridors',
  label: 'Corridors & Circulation'
}, {
  key: 'floors',
  label: 'Floors & Carpets'
}, {
  key: 'touchpoints',
  label: 'Touchpoints (handles, switches)'
}, {
  key: 'glass',
  label: 'Internal Glass & Partitions'
}, {
  key: 'waste',
  label: 'Waste & Recycling / Bins'
}, {
  key: 'external',
  label: 'External & Entrance Approach'
}];
const AUDIT_RATINGS = ['Excellent', 'Good', 'Fair', 'Poor', 'Fail'];

/* Report types that use a single photo + description per section (no before/after) */
const SINGLE_PHOTO_TYPES = ['kitchen_inspection', 'cleaning_audit'];
const ACCESS_CODES = [{
  code: 'R1',
  hint: 'Contractor installable access'
}, {
  code: 'R2',
  hint: 'Light/hatch obstructions'
}, {
  code: 'R3',
  hint: 'Voids / hidden ductwork'
}, {
  code: 'R4',
  hint: 'Final small areas remaining'
}, {
  code: 'G',
  hint: 'PO required, access installable'
}, {
  code: 'VR',
  hint: 'Vertical riser, specialist'
}];
const GREASE_LOCATIONS = [{
  key: 'behindFilters',
  label: 'Behind Filters'
}, {
  key: 'canopy1m',
  label: '1m from Canopy'
}, {
  key: 'canopy3m',
  label: '3m from Canopy'
}, {
  key: 'upstreamFan',
  label: 'Upstream of Fan'
}, {
  key: 'fan',
  label: 'Fan'
}, {
  key: 'dischargeDuct',
  label: 'Discharge Ductwork'
}];
const PHOTO_SECTIONS = {
  ductwork_pcr: [{
    key: 'canopyExtract',
    label: 'Canopy Extract Plenum'
  }, {
    key: 'ductwork1m',
    label: 'Ductwork 1m from Canopy'
  }, {
    key: 'ductwork3m',
    label: 'Ductwork 3m from Canopy'
  }, {
    key: 'midwayCanopyFan',
    label: 'Midway Canopy & Fan'
  }, {
    key: 'upstreamFan',
    label: 'Upstream of Fan'
  }, {
    key: 'fanUnit',
    label: 'Fan Unit'
  }, {
    key: 'dischargeDuct',
    label: 'Discharge Ductwork'
  }, {
    key: 'outletGrill',
    label: 'Outlet Grill / Termination'
  }],
  canopy_clean: [{
    key: 'canopyExterior',
    label: 'Canopy Exterior'
  }, {
    key: 'canopyInterior',
    label: 'Canopy Interior'
  }, {
    key: 'filtersInPlace',
    label: 'Filters In Place'
  }, {
    key: 'filtersRemoved',
    label: 'Filters Removed'
  }, {
    key: 'plenum',
    label: 'Plenum (behind Filters)'
  }, {
    key: 'lights',
    label: 'Canopy Lights'
  }],
  kitchen_deep: [{
    key: 'walls',
    label: 'Walls'
  }, {
    key: 'floor',
    label: 'Floor'
  }, {
    key: 'ceiling',
    label: 'Ceiling'
  }, {
    key: 'cookingEquipment',
    label: 'Cooking Equipment'
  }, {
    key: 'preparation',
    label: 'Preparation Surfaces'
  }, {
    key: 'shelving',
    label: 'Shelving & Storage'
  }, {
    key: 'sinks',
    label: 'Sinks & Drainage'
  }, {
    key: 'extraction',
    label: 'Extraction (visible)'
  }],
  kitchen_inspection: [{
    key: 'canopyExtract',
    label: 'Canopy Extract Plenum'
  }, {
    key: 'filters',
    label: 'Filters'
  }, {
    key: 'ductwork1m',
    label: 'Ductwork 1m from Canopy'
  }, {
    key: 'ductwork3m',
    label: 'Ductwork 3m from Canopy'
  }, {
    key: 'fanUnit',
    label: 'Fan Unit'
  }, {
    key: 'dischargeDuct',
    label: 'Discharge Ductwork'
  }, {
    key: 'accessPanels',
    label: 'Access Panels / Hatches'
  }, {
    key: 'outletGrill',
    label: 'Outlet Grill / Termination'
  }],
  cleaning_audit: [{
    key: 'reception',
    label: 'Reception & Entrance'
  }, {
    key: 'offices',
    label: 'Open-Plan Offices & Desks'
  }, {
    key: 'meeting',
    label: 'Meeting & Conference Rooms'
  }, {
    key: 'kitchen',
    label: 'Kitchen / Tea Points'
  }, {
    key: 'toilets',
    label: 'Toilets & Washrooms'
  }, {
    key: 'breakout',
    label: 'Breakout / Canteen Areas'
  }, {
    key: 'lifts',
    label: 'Lifts & Stairwells'
  }, {
    key: 'floors',
    label: 'Floors & Corridors'
  }, {
    key: 'waste',
    label: 'Waste & Recycling / Bins'
  }, {
    key: 'external',
    label: 'External & Entrance Approach'
  }, {
    key: 'issues',
    label: 'Issues / Defects Found'
  }]
};

/* ════════════════════════════════════════════════════════════════════════════
   INDEXEDDB — Photo storage (unlimited size)
   ═════════════════════════════════════════════════════════════════════════ */
const DB_NAME = 'wfm_db';
const DB_VERSION = 1;
const DB_STORE = 'photos';
let dbPromise = null;
function getDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function dbSet(key, value) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function dbGet(key) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const r = tx.objectStore(DB_STORE).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbDelete(key) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function dbListKeys() {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const r = tx.objectStore(DB_STORE).getAllKeys();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const load = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
};
const save = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};

/* ════════════════════════════════════════════════════════════════════════════
   UTILITIES
   ═════════════════════════════════════════════════════════════════════════ */
function nextJobId(typeCode) {
  const counter = load(STORAGE.COUNTER, {});
  const n = (counter[typeCode] || 1000) + 1;
  counter[typeCode] = n;
  save(STORAGE.COUNTER, counter);
  return `${typeCode}-${n}`;
}
function nextOrderId() {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getFullYear()).slice(-2)}/${Math.floor(Math.random() * 9000) + 1000}`;
}
function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}
function vibrate(pattern) {
  try {
    const s = load(STORAGE.SETTINGS, DEFAULT_SETTINGS);
    if (s.haptics && navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}
function compressImage(file, maxDim = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let {
          width,
          height
        } = img;
        if (width > height && width > maxDim) {
          height = height * maxDim / width;
          width = maxDim;
        } else if (height > maxDim) {
          width = width * maxDim / height;
          height = maxDim;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width);
        canvas.height = Math.round(height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function avgMicrons(report, which) {
  const vals = GREASE_LOCATIONS.map(l => parseFloat(report.greaseReadings?.[l.key]?.[which])).filter(n => !isNaN(n));
  if (vals.length === 0) return '0';
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length).toString();
}
function anyReadingOver500(report) {
  return GREASE_LOCATIONS.some(l => {
    const b = parseFloat(report.greaseReadings?.[l.key]?.before);
    const a = parseFloat(report.greaseReadings?.[l.key]?.after);
    return !isNaN(b) && b > 500 || !isNaN(a) && a > 500;
  });
}
function countPhotos(photos) {
  if (!photos) return 0;
  let n = 0;
  for (const k in photos) {
    const v = photos[k];
    if (Array.isArray(v)) n += v.length;else if (v && typeof v === 'object') {
      if (Array.isArray(v.before)) n += v.before.length;
      if (Array.isArray(v.after)) n += v.after.length;
      if (Array.isArray(v.single)) n += v.single.length;
    }
  }
  return n;
}
function emptyReport(type) {
  const t = REPORT_TYPES[type];
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    status: 'draft',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    customerName: '',
    siteManagerName: '',
    coding: 'R3',
    percentageCleaned: '100',
    cleanFrequency: '',
    siteName: '',
    siteAddress: '',
    sitePostcode: '',
    siteTel: '',
    jobId: nextJobId(t.code),
    orderId: nextOrderId(),
    operatives: [''],
    cleanDate: new Date().toISOString().slice(0, 10),
    reportDate: new Date().toISOString().slice(0, 10),
    arrivalTime: '',
    departureTime: '',
    greaseReadings: GREASE_LOCATIONS.reduce((a, l) => {
      a[l.key] = {
        before: '',
        after: '',
        comments: ''
      };
      return a;
    }, {}),
    perceivedGrease: 'Low',
    systemLength: '',
    numberOfFilters: '',
    canopyLightsCondition: 'Good',
    leaks: 'No',
    damage: 'No',
    fireCladdingIssues: 'No',
    otherDefects: 'No',
    systemNotes: '',
    fullSafeAccess: 'Yes',
    accessComments: '',
    equipmentUsed: '',
    chemicalsUsed: '',
    canopyNotes: '',
    ductworkNotes: '',
    structureNotes: '',
    tr19AccessWorks: type === 'ductwork_pcr' ? 'Cleaning of the Kitchen Extraction System.' : '',
    verticalRiserNotes: '',
    roofAdditionalNotes: '',
    engineerName: '',
    engineerSignature: '',
    customerSignature: '',
    customerSignedName: '',
    gpsLat: null,
    gpsLng: null,
    photoCount: 0,
    // Per-section photo descriptions (single-photo report types)
    photoNotes: {},
    // No Access Areas (all report types)
    noAccessNotes: '',
    // Kitchen Extraction Inspection (T9)
    inspectionFindings: '',
    recommendations: '',
    nextInspectionDue: '',
    // General Cleaning Audit
    auditScores: AUDIT_AREAS.reduce((a, l) => {
      a[l.key] = {
        rating: '',
        notes: ''
      };
      return a;
    }, {}),
    auditOverall: '',
    auditSummary: ''
  };
}

/* Convert an audit rating word to a numeric score (5=Excellent .. 1=Fail) */
function ratingScore(r) {
  const i = AUDIT_RATINGS.indexOf(r);
  return i < 0 ? 0 : 5 - i;
}
/* Average audit score across rated areas, returns {avg, pct, label} */
function auditResult(report) {
  const rated = AUDIT_AREAS.map(a => report.auditScores?.[a.key]?.rating).filter(Boolean);
  if (rated.length === 0) return {
    avg: 0,
    pct: 0,
    label: 'Not scored'
  };
  const total = rated.reduce((s, r) => s + ratingScore(r), 0);
  const avg = total / rated.length;
  const pct = Math.round(avg / 5 * 100);
  const label = pct >= 85 ? 'Excellent' : pct >= 70 ? 'Good' : pct >= 55 ? 'Fair' : pct >= 40 ? 'Poor' : 'Fail';
  return {
    avg: avg.toFixed(1),
    pct,
    label
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   GOOGLE DRIVE INTEGRATION (client-side, Google Identity Services + Drive REST)
   Scope drive.file = the app can only see/manage files it creates. Nothing else.
   ═════════════════════════════════════════════════════════════════════════ */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const BUILTIN_GOOGLE_CLIENT_ID = '61731569751-dqrcs8liiaj60brg8i5rmran1ento6re.apps.googleusercontent.com';
let _driveToken = null,
  _driveTokenExp = 0,
  _driveEmail = '';

// Always resolve to a usable Client ID: user-entered one, else the built-in.
function driveClientId(settings) {
  return (settings && settings.googleClientId || '').trim() || BUILTIN_GOOGLE_CLIENT_ID;
}
function driveConfigured(settings) {
  return !!driveClientId(settings);
}
function driveLibReady() {
  return !!(window.google && google.accounts && google.accounts.oauth2);
}
function driveConnected() {
  return !!_driveToken && Date.now() < _driveTokenExp;
}
function driveStatusEmail() {
  return _driveEmail;
}
function driveSignOut() {
  _driveToken = null;
  _driveTokenExp = 0;
  _driveEmail = '';
}

// Obtain an access token via Google Identity Services. interactive=true shows the
// account/consent popup; false attempts a silent refresh of an existing grant.
function driveGetToken(clientId, interactive) {
  return Promise.reject(new Error('Portfolio demo: Google Drive sync is switched off. In the real app, reports upload to the company Drive.'));
  return new Promise((resolve, reject) => {
    if (driveConnected()) return resolve(_driveToken);
    if (!driveLibReady()) return reject(new Error('Google sign-in not loaded — check your internet connection and try again.'));
    let done = false;
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: resp => {
        done = true;
        if (resp && resp.error) return reject(new Error(resp.error_description || resp.error));
        _driveToken = resp.access_token;
        _driveTokenExp = Date.now() + (resp.expires_in ? resp.expires_in : 3600) * 1000 - 60000;
        resolve(_driveToken);
      },
      error_callback: err => {
        done = true;
        reject(new Error(err && err.type || 'Google sign-in cancelled'));
      }
    });
    try {
      client.requestAccessToken({
        prompt: interactive ? 'consent' : ''
      });
    } catch (e) {
      reject(e);
    }
    setTimeout(() => {
      if (!done) reject(new Error('Google sign-in timed out. Please try again.'));
    }, 90000);
  });
}
async function driveApi(path, token, opts = {}) {
  const res = await fetch('https://www.googleapis.com/' + path, {
    ...opts,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(opts.headers || {})
    }
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Drive ' + res.status + ': ' + String(t).slice(0, 140));
  }
  return res.json();
}
async function driveEnsureFolder(token, name, parentId) {
  const safe = name.replace(/'/g, "\\'");
  let q = `name='${safe}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  if (parentId) q += ` and '${parentId}' in parents`;
  const found = await driveApi('drive/v3/files?spaces=drive&fields=files(id,name)&q=' + encodeURIComponent(q), token);
  if (found.files && found.files.length) return found.files[0].id;
  const meta = {
    name,
    mimeType: 'application/vnd.google-apps.folder'
  };
  if (parentId) meta.parents = [parentId];
  const created = await driveApi('drive/v3/files?fields=id', token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(meta)
  });
  return created.id;
}
async function driveUploadBlob(token, {
  name,
  blob,
  parentId
}) {
  const meta = {
    name
  };
  if (parentId) meta.parents = [parentId];
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(meta)], {
    type: 'application/json'
  }));
  form.append('file', blob);
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token
    },
    body: form
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Upload ' + res.status + ': ' + String(t).slice(0, 140));
  }
  return res.json();
}
function dataURLtoBlob(dataURL) {
  const parts = dataURL.split(',');
  const mime = (parts[0].match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(parts[1] || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], {
    type: mime
  });
}

// Upload a completed report to Drive. Photos are uploaded FIRST so every photo
// gets a Drive web link; those links are then embedded into the PDF (each thumbnail
// becomes tappable → opens the full image on the web). No big images in the PDF.
// Returns the Drive web link to the report PDF. onProgress(msg) for UI updates.
async function uploadReportToDrive(report, photos, settings, onProgress) {
  if (!driveConfigured(settings)) throw new Error('Google Drive is not set up. Add your Client ID in Settings.');
  const p = m => {
    try {
      onProgress && onProgress(m);
    } catch (_) {}
  };
  p('Connecting to Google Drive…');
  const cid = driveClientId(settings);
  let token;
  try {
    token = await driveGetToken(cid, false);
  } catch (_) {
    token = await driveGetToken(cid, true);
  }
  p('Preparing folders…');
  const rootId = await driveEnsureFolder(token, 'Wycombe FM Reports', null);
  const clean = s => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const subName = `${report.jobId || 'Report'} - ${clean(report.customerName) || 'Customer'}`.slice(0, 120);
  const subId = await driveEnsureFolder(token, subName, rootId);

  // 1) Upload every photo first, collecting a link for each (keyed to match the PDF)
  const photoLinks = {};
  const total = countPhotos(photos);
  if (total > 0) {
    const photosId = await driveEnsureFolder(token, 'Photos', subId);
    let n = 0;
    for (const key in photos) {
      const v = photos[key];
      let groups = []; // [groupName, array]
      if (Array.isArray(v)) groups = [['single', v]];else if (v && typeof v === 'object') {
        if (Array.isArray(v.before)) groups.push(['before', v.before]);
        if (Array.isArray(v.after)) groups.push(['after', v.after]);
        if (Array.isArray(v.single)) groups.push(['single', v.single]);
      }
      for (const [group, arr] of groups) {
        for (let i = 0; i < arr.length; i++) {
          n++;
          p(`Uploading photo ${n} of ${total}…`);
          const res = await driveUploadBlob(token, {
            name: `${key}_${group}_${i + 1}.jpg`,
            blob: dataURLtoBlob(arr[i]),
            parentId: photosId
          });
          if (res && res.webViewLink) photoLinks[`${key}|${group}|${i}`] = res.webViewLink;
        }
      }
    }
  }

  // 2) Build the PDF with those Drive links embedded on each thumbnail, then upload it
  p('Building report…');
  const doc = await generatePDF(report, photos, settings, {
    photoLinks
  });
  const pdfBlob = doc.output('blob');
  p('Uploading PDF…');
  const pdfName = `${report.jobId || 'WFM'}_${clean(report.customerName).replace(/\s+/g, '_') || 'report'}.pdf`;
  const pdfRes = await driveUploadBlob(token, {
    name: pdfName,
    blob: pdfBlob,
    parentId: subId
  });
  p('Done');
  return pdfRes.webViewLink || 'https://drive.google.com/drive/folders/' + subId;
}
async function loadReportPhotos(reportId) {
  const data = await dbGet(`photos_${reportId}`);
  return data || {};
}
async function saveReportPhotos(reportId, photos) {
  await dbSet(`photos_${reportId}`, photos);
}
async function deleteReportPhotos(reportId) {
  await dbDelete(`photos_${reportId}`);
}

/* ════════════════════════════════════════════════════════════════════════════
   ICONS
   ═════════════════════════════════════════════════════════════════════════ */
const Icon = ({
  name,
  size = 24,
  color = 'currentColor',
  stroke = 1.8
}) => {
  const p = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: stroke,
    strokeLinecap: 'round',
    strokeLinejoin: 'round'
  };
  switch (name) {
    case 'home':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M3 12l9-9 9 9"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M5 10v10h14V10"
      }));
    case 'list':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M8 6h13M8 12h13M8 18h13"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "3.5",
        cy: "6",
        r: "1.2"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "3.5",
        cy: "12",
        r: "1.2"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "3.5",
        cy: "18",
        r: "1.2"
      }));
    case 'users':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "9",
        cy: "7",
        r: "4"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"
      }));
    case 'gear':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("circle", {
        cx: "12",
        cy: "12",
        r: "3"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
      }));
    case 'plus':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M12 5v14M5 12h14"
      }));
    case 'arrow-left':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M19 12H5M12 19l-7-7 7-7"
      }));
    case 'arrow-right':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M5 12h14M12 5l7 7-7 7"
      }));
    case 'check':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M20 6L9 17l-5-5"
      }));
    case 'camera':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "12",
        cy: "13",
        r: "4"
      }));
    case 'pdf':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M14 2v6h6M9 13h6M9 17h6"
      }));
    case 'mail':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M22 6l-10 7L2 6"
      }));
    case 'trash':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
      }));
    case 'x':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M18 6L6 18M6 6l12 12"
      }));
    case 'share':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("circle", {
        cx: "18",
        cy: "5",
        r: "3"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "6",
        cy: "12",
        r: "3"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "18",
        cy: "19",
        r: "3"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"
      }));
    case 'copy':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("rect", {
        x: "9",
        y: "9",
        width: "13",
        height: "13",
        rx: "2"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
      }));
    case 'duct':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("rect", {
        x: "3",
        y: "8",
        width: "18",
        height: "8",
        rx: "1"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M7 8V5M11 8V5M15 8V5M19 8V5M7 19v-3M11 19v-3M15 19v-3M19 19v-3"
      }));
    case 'canopy':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M3 10l4-5h10l4 5"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M3 10v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M7 19v-4M12 19v-4M17 19v-4"
      }));
    case 'kitchen':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M4 21V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M4 13h16M9 6V3M15 6V3"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "9",
        cy: "17",
        r: "1"
      }));
    case 'search':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("circle", {
        cx: "11",
        cy: "11",
        r: "8"
      }), /*#__PURE__*/React.createElement("path", {
        d: "m21 21-4.3-4.3"
      }));
    case 'filter':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("polygon", {
        points: "22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"
      }));
    case 'check-circle':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M22 11.08V12a10 10 0 1 1-5.93-9.14"
      }), /*#__PURE__*/React.createElement("path", {
        d: "M22 4 12 14.01l-3-3"
      }));
    case 'download':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
      }), /*#__PURE__*/React.createElement("path", {
        d: "m7 10 5 5 5-5M12 15V3"
      }));
    case 'map-pin':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "12",
        cy: "10",
        r: "3"
      }));
    case 'alert':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
      }), /*#__PURE__*/React.createElement("line", {
        x1: "12",
        y1: "9",
        x2: "12",
        y2: "13"
      }), /*#__PURE__*/React.createElement("line", {
        x1: "12",
        y1: "17",
        x2: "12.01",
        y2: "17"
      }));
    case 'image':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("rect", {
        x: "3",
        y: "3",
        width: "18",
        height: "18",
        rx: "2",
        ry: "2"
      }), /*#__PURE__*/React.createElement("circle", {
        cx: "8.5",
        cy: "8.5",
        r: "1.5"
      }), /*#__PURE__*/React.createElement("polyline", {
        points: "21 15 16 10 5 21"
      }));
    case 'cloud-off':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6M5 5a8 8 0 0 0 4 15h9a5 5 0 0 0 1.7-.3"
      }), /*#__PURE__*/React.createElement("line", {
        x1: "1",
        y1: "1",
        x2: "23",
        y2: "23"
      }));
    case 'cloud-on':
      return /*#__PURE__*/React.createElement("svg", p, /*#__PURE__*/React.createElement("path", {
        d: "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"
      }));
    default:
      return null;
  }
};
const ReportIcon = ({
  type,
  size = 22
}) => {
  const k = REPORT_TYPES[type]?.iconKey;
  return /*#__PURE__*/React.createElement(Icon, {
    name: k || 'list',
    size: size
  });
};
/* ════════════════════════════════════════════════════════════════════════════
   PDF GENERATION — TR19 compliant, matches MicroSolve layout
   ═════════════════════════════════════════════════════════════════════════ */
async function generatePDF(report, photos, settings, opts) {
  opts = opts || {};
  const photoLinks = opts.photoLinks || null; // { 'sectionKey|group|index': driveWebUrl }
  const {
    jsPDF
  } = window.jspdf;
  const doc = new jsPDF({
    unit: 'pt',
    format: 'a4'
  });
  const page = {
    w: doc.internal.pageSize.getWidth(),
    h: doc.internal.pageSize.getHeight()
  };
  const M = 32;
  const NAVY = [11, 37, 69],
    GREEN = [31, 122, 77],
    RED = [168, 50, 50],
    AMBER = [184, 116, 26];
  const LINE = [229, 225, 214];
  const TYPECFG = REPORT_TYPES[report.type];
  const drawHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, page.w, 72, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(settings.companyShort, M, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(settings.companyAddress, M, 46);
    if (settings.companyTel || settings.companyEmail) {
      doc.text(`${settings.companyTel || ''}${settings.companyTel && settings.companyEmail ? '  •  ' : ''}${settings.companyEmail || ''}`, M, 58);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(report.jobId, page.w - M, 30, {
      align: 'right'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(report.coding, page.w - M, 46, {
      align: 'right'
    });
    doc.setFillColor(201, 162, 39);
    doc.rect(0, 72, page.w, 2, 'F');
  };
  const drawTitle = title => {
    doc.setFillColor(...NAVY);
    doc.rect(M, 90, page.w - M * 2, 32, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(title, page.w / 2, 111, {
      align: 'center'
    });
  };
  const drawSectionBar = (y, label) => {
    doc.setFillColor(...NAVY);
    doc.rect(M, y, page.w - M * 2, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(label, M + 10, y + 15);
  };
  const drawSubBar = (y, label) => {
    doc.setFillColor(232, 228, 217);
    doc.rect(M, y, page.w - M * 2, 18, 'F');
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(label, M + 10, y + 13);
  };
  const drawFooter = () => {
    const y = page.h - 32;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(M, y - 6, page.w - M, y - 6);
    doc.setTextColor(120, 120, 120);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`${settings.companyName} • ${settings.companyAddress}`, page.w / 2, y + 4, {
      align: 'center'
    });
    doc.text(`${settings.companyTel || ''}  ${settings.companyEmail || ''}  ${settings.companyWebsite || ''}`, page.w / 2, y + 15, {
      align: 'center'
    });
  };

  /* PAGE 1: Details + (optional) grease */
  drawHeader();
  drawTitle(TYPECFG.label);
  drawSectionBar(135, 'Details');
  drawSubBar(160, 'Customer                Site Manager                Visit Details');
  doc.autoTable({
    startY: 182,
    margin: {
      left: M,
      right: M
    },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 5,
      lineColor: LINE,
      lineWidth: 0.4,
      textColor: [10, 15, 28]
    },
    headStyles: {
      fillColor: [245, 243, 238],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
      fontSize: 8
    },
    head: [['Customer', 'Site Manager', 'Coding', '% Cleaned', 'Frequency']],
    body: [[report.customerName || '-', report.siteManagerName || '-', report.coding || '-', `${report.percentageCleaned || '-'}%`, report.cleanFrequency || '-']]
  });
  let y = doc.lastAutoTable.finalY + 4;
  drawSubBar(y, 'Site');
  doc.autoTable({
    startY: y + 22,
    margin: {
      left: M,
      right: M
    },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 5,
      lineColor: LINE,
      lineWidth: 0.4
    },
    headStyles: {
      fillColor: [245, 243, 238],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
      fontSize: 8
    },
    head: [['Name', 'Address', 'Postcode', 'Tel']],
    body: [[report.siteName || '-', report.siteAddress || '-', report.sitePostcode || '-', report.siteTel || '-']]
  });
  y = doc.lastAutoTable.finalY + 4;
  drawSubBar(y, 'References          Operatives          Date          Time');
  const opsList = (report.operatives || []).filter(o => o).join(' • ') || '-';
  doc.autoTable({
    startY: y + 22,
    margin: {
      left: M,
      right: M
    },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 5,
      lineColor: LINE,
      lineWidth: 0.4
    },
    headStyles: {
      fillColor: [245, 243, 238],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
      fontSize: 8
    },
    head: [['Job ID', 'Operatives', 'Clean Date', 'Arrival']],
    body: [[report.jobId, opsList, formatDate(report.cleanDate), report.arrivalTime || '-'], [{
      content: `Order: ${report.orderId}`,
      styles: {
        fontStyle: 'bold'
      }
    }, '', `Report: ${formatDate(report.reportDate)}`, `Departure: ${report.departureTime || '-'}`]]
  });
  y = doc.lastAutoTable.finalY + 12;
  const isInspection = report.type === 'kitchen_inspection';
  if (report.type === 'ductwork_pcr' || isInspection) {
    drawSectionBar(y, isInspection ? 'Grease Deposit Survey (TR19)' : 'Wet Film Thickness Test');
    y += 25;
    drawSubBar(y, 'Grease Micron Readings');
    y += 22;
    const grC = report.perceivedGrease === 'High' || report.perceivedGrease === 'Very High' ? RED : report.perceivedGrease === 'Medium' ? AMBER : GREEN;
    if (isInspection) {
      // Inspection: single Reading column, no before/after, no defaults
      const greaseRows = GREASE_LOCATIONS.map(loc => {
        const r = report.greaseReadings[loc.key] || {};
        return [loc.label, r.before ? `${r.before} microns` : '-', r.comments || ''];
      });
      doc.autoTable({
        startY: y,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          cellPadding: 5,
          lineColor: LINE,
          lineWidth: 0.4
        },
        headStyles: {
          fillColor: [245, 243, 238],
          textColor: [71, 85, 105],
          fontStyle: 'bold',
          fontSize: 8.5
        },
        columnStyles: {
          0: {
            cellWidth: 170
          },
          1: {
            cellWidth: 110
          }
        },
        head: [['Location', 'Reading (microns)', 'Comments']],
        body: greaseRows
      });
      y = doc.lastAutoTable.finalY + 4;
      drawSubBar(y, 'Summary');
      y += 22;
      doc.autoTable({
        startY: y,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          cellPadding: 6,
          lineColor: LINE,
          lineWidth: 0.4,
          fontStyle: 'bold'
        },
        body: [[{
          content: 'Average Reading',
          styles: {
            fillColor: [245, 243, 238]
          }
        }, {
          content: `${avgMicrons(report, 'before')} microns`,
          styles: {
            halign: 'center'
          }
        }, {
          content: 'Perceived Level of Grease',
          styles: {
            fillColor: [245, 243, 238]
          }
        }, {
          content: report.perceivedGrease || '-',
          styles: {
            fillColor: grC,
            textColor: [255, 255, 255],
            halign: 'center'
          }
        }]]
      });
    } else {
      // Ductwork PCR: before/after, TR19 post-clean ≤50 micron standard
      const greaseRows = GREASE_LOCATIONS.map(loc => {
        const r = report.greaseReadings[loc.key] || {};
        return [loc.label, r.before ? `${r.before} microns` : '-', r.after ? `${r.after} microns` : '-', r.comments || ''];
      });
      doc.autoTable({
        startY: y,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          cellPadding: 5,
          lineColor: LINE,
          lineWidth: 0.4
        },
        headStyles: {
          fillColor: [245, 243, 238],
          textColor: [71, 85, 105],
          fontStyle: 'bold',
          fontSize: 8.5
        },
        head: [['Location', 'Before Clean', 'After Clean (TR19 <50 microns)', 'Comments']],
        body: greaseRows
      });
      y = doc.lastAutoTable.finalY + 4;
      drawSubBar(y, 'Average');
      y += 22;
      const afterAvg = parseFloat(avgMicrons(report, 'after'));
      const pass = afterAvg > 0 && afterAvg < 50;
      doc.autoTable({
        startY: y,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          cellPadding: 5,
          lineColor: LINE,
          lineWidth: 0.4
        },
        headStyles: {
          fillColor: [245, 243, 238],
          textColor: [71, 85, 105],
          fontStyle: 'bold',
          fontSize: 8.5
        },
        head: [['Before Clean Average', 'After Clean Average']],
        body: [[`${avgMicrons(report, 'before')} microns`, {
          content: `${avgMicrons(report, 'after')} microns`,
          styles: {
            fillColor: afterAvg > 0 ? pass ? GREEN : RED : [255, 255, 255],
            textColor: afterAvg > 0 ? [255, 255, 255] : [10, 15, 28],
            fontStyle: 'bold'
          }
        }]]
      });
      y = doc.lastAutoTable.finalY + 4;
      drawSubBar(y, 'TR19 Compliance');
      y += 22;
      doc.autoTable({
        startY: y,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9,
          cellPadding: 6,
          lineColor: LINE,
          lineWidth: 0.4,
          fontStyle: 'bold'
        },
        body: [[{
          content: 'Post-Clean Average Below 50 microns (TR19)',
          styles: {
            fillColor: [245, 243, 238]
          }
        }, {
          content: pass ? 'Yes — Compliant' : 'No',
          styles: {
            fillColor: pass ? GREEN : RED,
            textColor: [255, 255, 255],
            halign: 'center'
          }
        }, {
          content: 'Perceived Level of Grease',
          styles: {
            fillColor: [245, 243, 238]
          }
        }, {
          content: report.perceivedGrease,
          styles: {
            fillColor: grC,
            textColor: [255, 255, 255],
            halign: 'center'
          }
        }]]
      });
    }
  }
  if (report.type === 'cleaning_audit') {
    drawSectionBar(y, 'Cleanliness Audit Scores');
    y += 25;
    const ratingColor = r => r === 'Excellent' || r === 'Good' ? GREEN : r === 'Fair' ? AMBER : r === 'Poor' || r === 'Fail' ? RED : [245, 243, 238];
    const ratingText = r => r && (r === 'Fair' || !r) ? [10, 15, 28] : r ? [255, 255, 255] : [150, 150, 150];
    const auditRows = AUDIT_AREAS.map(a => {
      const s = report.auditScores?.[a.key] || {};
      return [a.label, {
        content: s.rating || '—',
        styles: {
          fillColor: ratingColor(s.rating),
          textColor: s.rating ? [255, 255, 255] : [150, 150, 150],
          halign: 'center',
          fontStyle: 'bold'
        }
      }, s.notes || ''];
    });
    doc.autoTable({
      startY: y,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 5,
        lineColor: LINE,
        lineWidth: 0.4
      },
      headStyles: {
        fillColor: [245, 243, 238],
        textColor: [71, 85, 105],
        fontStyle: 'bold',
        fontSize: 8.5
      },
      columnStyles: {
        0: {
          cellWidth: 150
        },
        1: {
          cellWidth: 75
        }
      },
      head: [['Area', 'Rating', 'Notes']],
      body: auditRows
    });
    y = doc.lastAutoTable.finalY + 6;
    const res = auditResult(report);
    const rc = res.pct >= 70 ? GREEN : res.pct >= 55 ? AMBER : RED;
    drawSubBar(y, 'Overall Result');
    y += 22;
    doc.autoTable({
      startY: y,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 11,
        cellPadding: 8,
        lineColor: LINE,
        lineWidth: 0.4,
        fontStyle: 'bold'
      },
      body: [[{
        content: 'Overall Cleanliness Score',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: `${res.pct}%`,
        styles: {
          fillColor: rc,
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }, {
        content: res.label,
        styles: {
          fillColor: rc,
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }]]
    });
  }
  drawFooter();

  /* PHOTO PAGES — flowing grid, ALL photos, auto-paginating */
  const sections = PHOTO_SECTIONS[report.type] || [];
  const PCOLS = 3,
    PGAP = 8;
  const pGridW = page.w - M * 2;
  const pThumbW = (pGridW - PGAP * (PCOLS - 1)) / PCOLS;
  const pThumbH = pThumbW * 0.72;
  const P_TOP = 90,
    P_BOTTOM = page.h - 46;
  let py = 0,
    photosStarted = false;
  const newPhotoPage = () => {
    doc.addPage();
    drawHeader();
    drawFooter();
    drawSectionBar(P_TOP, 'Photographic Evidence');
    return P_TOP + 34;
  };
  const pNeed = h => {
    if (py + h > P_BOTTOM) {
      py = newPhotoPage();
    }
  };
  const pBand = label => {
    pNeed(22);
    drawSubBar(py, label);
    py += 22;
  };
  const pMini = (label, color) => {
    pNeed(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...(color || NAVY));
    doc.text(label, M, py + 2);
    py += 14;
  };
  const pGrid = (arr, keyPrefix) => {
    for (let i = 0; i < arr.length; i += PCOLS) {
      pNeed(pThumbH + PGAP);
      for (let c = 0; c < PCOLS && i + c < arr.length; c++) {
        const x = M + c * (pThumbW + PGAP);
        try {
          doc.addImage(arr[i + c], 'JPEG', x, py, pThumbW, pThumbH);
        } catch (e) {}
        if (photoLinks && keyPrefix) {
          const url = photoLinks[keyPrefix + '|' + (i + c)];
          if (url) {
            try {
              doc.link(x, py, pThumbW, pThumbH, {
                url
              });
            } catch (e) {}
          }
        }
      }
      py += pThumbH + PGAP;
    }
  };
  const pDesc = text => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(60, 60, 60);
    const lines = doc.splitTextToSize(text, pGridW);
    pNeed(lines.length * 11 + 4);
    doc.text(lines, M, py + 2);
    py += lines.length * 11 + 6;
  };
  const singleMode = SINGLE_PHOTO_TYPES.includes(report.type);
  for (const s of sections) {
    if (singleMode) {
      const arr = photos[s.key]?.single || [];
      const note = (report.photoNotes || {})[s.key] || '';
      if (arr.length === 0 && !note.trim()) continue;
      if (!photosStarted) {
        py = newPhotoPage();
        photosStarted = true;
      } else {
        pNeed(22 + (note ? 24 : 0) + pThumbH + PGAP);
      }
      pBand(s.label);
      if (note.trim()) pDesc(note);
      if (arr.length) pGrid(arr, s.key + '|single');
      py += 8;
      continue;
    }
    const beforeArr = photos[s.key]?.before || [];
    const afterArr = photos[s.key]?.after || [];
    if (beforeArr.length === 0 && afterArr.length === 0) continue;
    if (!photosStarted) {
      py = newPhotoPage();
      photosStarted = true;
    } else {
      pNeed(22 + 14 + pThumbH + PGAP);
    } // keep section heading with its first row
    pBand(s.label);
    if (beforeArr.length) {
      pMini(`Before  (${beforeArr.length})`, RED);
      pGrid(beforeArr, s.key + '|before');
    }
    if (afterArr.length) {
      pMini(`After  (${afterArr.length})`, GREEN);
      pGrid(afterArr, s.key + '|after');
    }
    py += 8;
  }

  /* SCHEMATIC */
  if ((photos.schematic || []).length > 0) {
    doc.addPage();
    drawHeader();
    drawSectionBar(90, 'Schematic / System Diagram');
    try {
      const img = photos.schematic[0];
      const imgEl = new Image();
      await new Promise(res => {
        imgEl.onload = res;
        imgEl.onerror = res;
        imgEl.src = img;
      });
      const maxW = page.w - M * 2;
      const maxH = page.h - 200;
      let w = imgEl.width,
        h = imgEl.height;
      const scale = Math.min(maxW / w, maxH / h);
      w *= scale;
      h *= scale;
      doc.addImage(img, 'JPEG', (page.w - w) / 2, 130, w, h);
    } catch (e) {}
    drawFooter();
  }

  /* NO ACCESS AREAS */
  const noAccessPhotos = photos.noAccess || [];
  if (report.noAccessNotes && report.noAccessNotes.trim() || noAccessPhotos.length > 0) {
    doc.addPage();
    drawHeader();
    drawFooter();
    drawSectionBar(90, 'No Access Areas');
    let ny = 124;
    drawSubBar(ny, 'Areas Not Accessed / Not Cleaned');
    ny += 22;
    doc.autoTable({
      startY: ny,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        cellPadding: 8,
        lineColor: LINE,
        lineWidth: 0.4,
        minCellHeight: 40,
        valign: 'top'
      },
      body: [[report.noAccessNotes || 'No specific no-access areas recorded.']]
    });
    ny = doc.lastAutoTable.finalY + 10;
    if (noAccessPhotos.length) {
      drawSubBar(ny, `Evidence Photos  (${noAccessPhotos.length})`);
      ny += 24;
      for (let i = 0; i < noAccessPhotos.length; i += PCOLS) {
        if (ny + pThumbH > P_BOTTOM) {
          doc.addPage();
          drawHeader();
          drawFooter();
          drawSectionBar(90, 'No Access Areas');
          ny = 124;
        }
        for (let c = 0; c < PCOLS && i + c < noAccessPhotos.length; c++) {
          const x = M + c * (pThumbW + PGAP);
          try {
            doc.addImage(noAccessPhotos[i + c], 'JPEG', x, ny, pThumbW, pThumbH);
          } catch (e) {}
          if (photoLinks) {
            const url = photoLinks['noAccess|single|' + (i + c)];
            if (url) {
              try {
                doc.link(x, ny, pThumbW, pThumbH, {
                  url
                });
              } catch (e) {}
            }
          }
        }
        ny += pThumbH + PGAP;
      }
    }
  }

  /* SYSTEM & ACCESS (not for cleaning audits) */
  if (report.type !== 'cleaning_audit') {
    doc.addPage();
    drawHeader();
    drawSectionBar(90, 'System');
    drawSubBar(115, 'Details                                        Canopy');
    doc.autoTable({
      startY: 138,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 5,
        lineColor: LINE,
        lineWidth: 0.4
      },
      headStyles: {
        fillColor: [245, 243, 238],
        textColor: [71, 85, 105],
        fontStyle: 'bold',
        fontSize: 8.5
      },
      head: [['Length', 'Number of Filters', 'Condition of Canopy Lights']],
      body: [[report.systemLength || '-', report.numberOfFilters || '-', {
        content: report.canopyLightsCondition,
        styles: {
          fillColor: report.canopyLightsCondition === 'Good' ? GREEN : report.canopyLightsCondition === 'Fair' ? AMBER : RED,
          textColor: [255, 255, 255],
          halign: 'center',
          fontStyle: 'bold'
        }
      }]]
    });
    let yy = doc.lastAutoTable.finalY + 4;
    drawSubBar(yy, 'Additional Structural Information');
    yy += 22;
    const sCol = v => v === 'Yes' ? RED : GREEN;
    doc.autoTable({
      startY: yy,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 5,
        lineColor: LINE,
        lineWidth: 0.4,
        fontStyle: 'bold'
      },
      body: [[{
        content: 'Leaks?',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: report.leaks,
        styles: {
          fillColor: sCol(report.leaks),
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }, {
        content: 'Fire Cladding Issues?',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: report.fireCladdingIssues,
        styles: {
          fillColor: sCol(report.fireCladdingIssues),
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }], [{
        content: 'Damage?',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: report.damage,
        styles: {
          fillColor: sCol(report.damage),
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }, {
        content: 'Other Defects?',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: report.otherDefects,
        styles: {
          fillColor: sCol(report.otherDefects),
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }]]
    });
    yy = doc.lastAutoTable.finalY + 4;
    drawSubBar(yy, 'System Notes');
    yy += 22;
    doc.autoTable({
      startY: yy,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        cellPadding: 8,
        lineColor: LINE,
        lineWidth: 0.4,
        minCellHeight: 40,
        valign: 'top'
      },
      body: [[report.systemNotes || ' ']]
    });
    yy = doc.lastAutoTable.finalY + 12;
    drawSectionBar(yy, 'Access');
    yy += 25;
    drawSubBar(yy, 'Cleaning Access');
    yy += 22;
    doc.autoTable({
      startY: yy,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 6,
        lineColor: LINE,
        lineWidth: 0.4,
        fontStyle: 'bold'
      },
      body: [[{
        content: 'Full and Safe Cleaning Access?',
        styles: {
          fillColor: [245, 243, 238]
        }
      }, {
        content: report.fullSafeAccess,
        styles: {
          fillColor: report.fullSafeAccess === 'Yes' ? GREEN : RED,
          textColor: [255, 255, 255],
          halign: 'center'
        }
      }]]
    });
    yy = doc.lastAutoTable.finalY + 4;
    drawSubBar(yy, 'Comments');
    yy += 22;
    doc.autoTable({
      startY: yy,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        cellPadding: 8,
        lineColor: LINE,
        lineWidth: 0.4,
        minCellHeight: 30,
        valign: 'top'
      },
      body: [[report.accessComments || ' ']]
    });
    if (report.equipmentUsed || report.chemicalsUsed) {
      yy = doc.lastAutoTable.finalY + 12;
      drawSubBar(yy, 'Equipment & Chemicals Used');
      yy += 22;
      doc.autoTable({
        startY: yy,
        margin: {
          left: M,
          right: M
        },
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 9.5,
          cellPadding: 6,
          lineColor: LINE,
          lineWidth: 0.4,
          valign: 'top'
        },
        head: [['Equipment', 'Chemicals / Products']],
        headStyles: {
          fillColor: [245, 243, 238],
          textColor: [71, 85, 105],
          fontStyle: 'bold'
        },
        body: [[report.equipmentUsed || '-', report.chemicalsUsed || '-']]
      });
    }
    drawFooter();
  } /* end System & Access (non-audit) */

  /* EXECUTIVE SUMMARY */
  doc.addPage();
  drawHeader();
  drawSectionBar(90, report.type === 'kitchen_inspection' ? 'Findings & Recommendations' : report.type === 'cleaning_audit' ? 'Audit Summary' : 'Executive Summary');
  let summaryFields;
  if (report.type === 'kitchen_inspection') {
    summaryFields = [['Inspection Findings', report.inspectionFindings], ['Recommendations', report.recommendations], ['Additional Structure Notes', report.structureNotes], ['Next Inspection / Clean Due', report.nextInspectionDue ? formatDate(report.nextInspectionDue) : '']];
  } else if (report.type === 'cleaning_audit') {
    summaryFields = [['Audit Summary & Corrective Actions', report.auditSummary], ['Additional Notes', report.structureNotes]];
  } else {
    summaryFields = [['Extract Canopy(s) Notes', report.canopyNotes], ...(report.type === 'ductwork_pcr' ? [['Ductwork Cleanliness (TR19 Grease Guidance)', report.ductworkNotes]] : []), ['Additional Structure Notes', report.structureNotes], ...(report.type === 'ductwork_pcr' ? [['TR19 Access Works', report.tr19AccessWorks]] : []), ...(report.type === 'ductwork_pcr' ? [['Vertical Riser', report.verticalRiserNotes]] : []), ['Roof and Additional Notes', report.roofAdditionalNotes]];
  }
  let ey = 120;
  summaryFields.forEach(([label, val]) => {
    if (ey > 720) {
      doc.addPage();
      drawHeader();
      ey = 90;
    }
    drawSubBar(ey, label);
    ey += 20;
    doc.autoTable({
      startY: ey,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        cellPadding: 8,
        lineColor: LINE,
        lineWidth: 0.4,
        minCellHeight: 30,
        valign: 'top'
      },
      body: [[val || ' ']]
    });
    ey = doc.lastAutoTable.finalY + 6;
  });
  if (ey > 620) {
    doc.addPage();
    drawHeader();
    ey = 90;
  }
  drawSectionBar(ey, 'Confirmation');
  ey += 25;
  drawSubBar(ey, 'Engineer Sign-off');
  ey += 20;
  doc.autoTable({
    startY: ey,
    margin: {
      left: M,
      right: M
    },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 10,
      cellPadding: 10,
      lineColor: LINE,
      lineWidth: 0.4,
      minCellHeight: 80,
      valign: 'top'
    },
    columnStyles: {
      0: {
        cellWidth: 200
      }
    },
    body: [[`Engineer Name\n\n${report.engineerName || '-'}\n\nDate: ${formatDate(report.reportDate)}`, 'Signature']]
  });
  if (report.engineerSignature) {
    try {
      doc.addImage(report.engineerSignature, 'PNG', M + 220, doc.lastAutoTable.finalY - 70, 160, 55);
    } catch (e) {}
  }
  if (report.customerSignature || report.customerSignedName) {
    ey = doc.lastAutoTable.finalY + 6;
    drawSubBar(ey, 'Customer Acknowledgment');
    ey += 20;
    doc.autoTable({
      startY: ey,
      margin: {
        left: M,
        right: M
      },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 10,
        cellPadding: 10,
        lineColor: LINE,
        lineWidth: 0.4,
        minCellHeight: 80,
        valign: 'top'
      },
      columnStyles: {
        0: {
          cellWidth: 200
        }
      },
      body: [[`Customer / Site Manager\n\n${report.customerSignedName || report.siteManagerName || '-'}\n\nDate: ${formatDate(report.reportDate)}`, 'Signature']]
    });
    if (report.customerSignature) {
      try {
        doc.addImage(report.customerSignature, 'PNG', M + 220, doc.lastAutoTable.finalY - 70, 160, 55);
      } catch (e) {}
    }
  }
  drawFooter();

  /* TR19 CERTIFICATE (ductwork only) */
  if (report.type === 'ductwork_pcr') {
    doc.addPage();
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(2);
    doc.rect(M, M, page.w - M * 2, page.h - M * 2);
    doc.setLineWidth(0.5);
    doc.rect(M + 8, M + 8, page.w - M * 2 - 16, page.h - M * 2 - 16);
    doc.setFillColor(...NAVY);
    doc.rect(M + 8, M + 8, page.w - M * 2 - 16, 52, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text(settings.companyShort, page.w / 2, M + 38, {
      align: 'center'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('COMMERCIAL EXTRACTION CLEANING', page.w / 2, M + 52, {
      align: 'center'
    });
    doc.setTextColor(11, 37, 69);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('TR19 CLEANING CERTIFICATE', page.w / 2, 140, {
      align: 'center'
    });
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.8);
    doc.line(page.w / 2 - 100, 148, page.w / 2 + 100, 148);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('This is to certify that the kitchen extract cleaning system at', page.w / 2, 190, {
      align: 'center'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(report.customerName || '-', page.w / 2, 215, {
      align: 'center'
    });
    doc.text(report.siteName || '-', page.w / 2, 232, {
      align: 'center'
    });
    doc.text(report.siteAddress || '-', page.w / 2, 249, {
      align: 'center'
    });
    doc.text(report.sitePostcode || '-', page.w / 2, 266, {
      align: 'center'
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Has been cleaned by ${settings.companyShort} on`, page.w / 2, 300, {
      align: 'center'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(formatDate(report.cleanDate), page.w / 2, 320, {
      align: 'center'
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Declaration', page.w / 2, 365, {
      align: 'center'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const decl1 = 'At that time the system was clean and in proper working order. The work was carried out in accordance with the guidelines set out in TR19 and the contract specification. Any inaccessible areas have been reported to the customer.';
    const decl2 = `${settings.companyName} hereby declare no Liability and/or responsibility will be accepted as a result of any damage and/or financial loss resulting from the failure to clean consequent upon inadequate access to the kitchen extraction system.`;
    const decl3 = 'This certificate should be displayed on site for local fire authority, insurance company and environmental health services.';
    let dy = 385;
    [decl1, decl2, decl3].forEach(d => {
      const lines = doc.splitTextToSize(d, page.w - M * 2 - 60);
      doc.text(lines, page.w / 2, dy, {
        align: 'center'
      });
      dy += lines.length * 12 + 10;
    });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Issued by', page.w / 2, dy + 15, {
      align: 'center'
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(settings.companyShort, page.w / 2, dy + 33, {
      align: 'center'
    });
    doc.text(settings.companyAddress, page.w / 2, dy + 47, {
      align: 'center'
    });
    if (settings.companyTel) doc.text(settings.companyTel, page.w / 2, dy + 61, {
      align: 'center'
    });
    if (settings.companyEmail) doc.text(settings.companyEmail, page.w / 2, dy + 75, {
      align: 'center'
    });
    doc.setFillColor(201, 162, 39);
    doc.circle(page.w / 2, dy + 115, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('TR19', page.w / 2, dy + 114, {
      align: 'center'
    });
    doc.text('CERTIFIED', page.w / 2, dy + 123, {
      align: 'center'
    });
  }
  return doc;
}
/* ════════════════════════════════════════════════════════════════════════════
   SHARED COMPONENTS
   ═════════════════════════════════════════════════════════════════════════ */
function SignaturePad({
  value,
  onChange
}) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const r = c.getBoundingClientRect();
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b2545';
    ctx.lineWidth = 2.4;
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height);
      img.src = value;
    }
  }, []);
  const pos = e => {
    const r = ref.current.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return {
      x: t.clientX - r.left,
      y: t.clientY - r.top
    };
  };
  const start = e => {
    e.preventDefault();
    drawing.current = true;
    last.current = pos(e);
  };
  const move = e => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = ref.current.getContext('2d');
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(ref.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    onChange('');
  };
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("canvas", {
    ref: ref,
    className: "signature-pad",
    onMouseDown: start,
    onMouseMove: move,
    onMouseUp: end,
    onMouseLeave: end,
    onTouchStart: start,
    onTouchMove: move,
    onTouchEnd: end
  }), /*#__PURE__*/React.createElement("button", {
    onClick: clear,
    className: "btn-ghost",
    style: {
      marginTop: 6,
      padding: '6px 10px',
      fontSize: 12
    }
  }, "Clear signature"));
}
function PhotoCapture({
  photos,
  onChange,
  label,
  onView,
  multiple = true
}) {
  const camRef = useRef(null);
  const galRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const handleFiles = async e => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setBusy(true);
    try {
      const compressed = await Promise.all(files.map(f => compressImage(f)));
      onChange([...(photos || []), ...compressed]);
      vibrate(30);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };
  const remove = i => {
    onChange(photos.filter((_, idx) => idx !== i));
    vibrate(20);
  };
  const canAddMore = multiple || (photos || []).length === 0;
  return /*#__PURE__*/React.createElement("div", null, label && /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      fontWeight: 700,
      letterSpacing: '.05em',
      textTransform: 'uppercase',
      color: '#475569',
      marginBottom: 6
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    className: "photo-row"
  }, (photos || []).map((src, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      position: 'relative'
    }
  }, /*#__PURE__*/React.createElement("img", {
    src: src,
    className: "ph-thumb",
    onClick: () => onView && onView(photos, i),
    alt: ""
  }), /*#__PURE__*/React.createElement("button", {
    onClick: () => remove(i),
    style: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 22,
      height: 22,
      borderRadius: '50%',
      background: '#a83232',
      color: '#fff',
      fontSize: 14,
      fontWeight: 700,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0 2px 4px rgba(0,0,0,.3)'
    }
  }, "\xD7"))), canAddMore && /*#__PURE__*/React.createElement("button", {
    onClick: () => !busy && camRef.current.click(),
    className: "ph-add"
  }, busy ? /*#__PURE__*/React.createElement("span", {
    className: "loader dark"
  }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
    name: "camera",
    size: 20
  }), /*#__PURE__*/React.createElement("span", null, "Camera"))), canAddMore && /*#__PURE__*/React.createElement("button", {
    onClick: () => !busy && galRef.current.click(),
    className: "ph-add"
  }, busy ? /*#__PURE__*/React.createElement("span", {
    className: "loader dark"
  }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
    name: "image",
    size: 20
  }), /*#__PURE__*/React.createElement("span", null, "Gallery"))), /*#__PURE__*/React.createElement("input", {
    ref: camRef,
    type: "file",
    accept: "image/*",
    capture: "environment",
    multiple: multiple,
    onChange: handleFiles,
    style: {
      display: 'none'
    }
  }), /*#__PURE__*/React.createElement("input", {
    ref: galRef,
    type: "file",
    accept: "image/*",
    multiple: multiple,
    onChange: handleFiles,
    style: {
      display: 'none'
    }
  })));
}
function PhotoViewer({
  photos,
  index,
  onClose
}) {
  const [idx, setIdx] = useState(index || 0);
  useEffect(() => {
    const h = e => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setIdx(i => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setIdx(i => Math.min(photos.length - 1, i + 1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [photos.length, onClose]);
  return /*#__PURE__*/React.createElement("div", {
    className: "photo-viewer",
    onClick: onClose
  }, /*#__PURE__*/React.createElement("button", {
    className: "photo-viewer-close",
    onClick: onClose
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "x",
    size: 22
  })), /*#__PURE__*/React.createElement("img", {
    src: photos[idx],
    onClick: e => e.stopPropagation(),
    alt: ""
  }), photos.length > 1 && /*#__PURE__*/React.createElement(React.Fragment, null, idx > 0 && /*#__PURE__*/React.createElement("button", {
    onClick: e => {
      e.stopPropagation();
      setIdx(idx - 1);
    },
    style: {
      position: 'fixed',
      left: 16,
      top: '50%',
      transform: 'translateY(-50%)',
      width: 44,
      height: 44,
      borderRadius: '50%',
      background: 'rgba(255,255,255,.15)',
      color: '#fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-left"
  })), idx < photos.length - 1 && /*#__PURE__*/React.createElement("button", {
    onClick: e => {
      e.stopPropagation();
      setIdx(idx + 1);
    },
    style: {
      position: 'fixed',
      right: 16,
      top: '50%',
      transform: 'translateY(-50%)',
      width: 44,
      height: 44,
      borderRadius: '50%',
      background: 'rgba(255,255,255,.15)',
      color: '#fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-right"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'fixed',
      bottom: 'calc(20px + var(--sab))',
      left: '50%',
      transform: 'translateX(-50%)',
      color: '#fff',
      fontSize: 13,
      fontWeight: 600,
      background: 'rgba(255,255,255,.15)',
      padding: '6px 14px',
      borderRadius: 30,
      backdropFilter: 'blur(6px)'
    }
  }, idx + 1, " / ", photos.length)));
}
function ConfirmModal({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive,
  onConfirm,
  onCancel
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "modal-bg center",
    onClick: onCancel
  }, /*#__PURE__*/React.createElement("div", {
    className: "modal-card",
    onClick: e => e.stopPropagation(),
    style: {
      padding: 24
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 48,
      height: 48,
      borderRadius: '50%',
      background: destructive ? 'var(--red-soft)' : 'var(--amber-soft)',
      color: destructive ? 'var(--red)' : 'var(--amber)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      margin: '0 auto 14px'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 24
  })), /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: '0 0 6px',
      textAlign: 'center',
      fontSize: 17,
      fontWeight: 800,
      color: 'var(--ink)'
    }
  }, title), /*#__PURE__*/React.createElement("p", {
    style: {
      margin: '0 0 20px',
      textAlign: 'center',
      fontSize: 13.5,
      color: '#475569',
      lineHeight: 1.45
    }
  }, message), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary",
    style: {
      flex: 1
    },
    onClick: onCancel
  }, cancelLabel), /*#__PURE__*/React.createElement("button", {
    className: `btn ${destructive ? 'btn-danger' : 'btn-primary'}`,
    style: {
      flex: 1
    },
    onClick: onConfirm
  }, confirmLabel))));
}
function Toast({
  message,
  type
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: `toast ${type}`
  }, type === 'success' && /*#__PURE__*/React.createElement(Icon, {
    name: "check-circle",
    size: 18
  }), type === 'error' && /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 18
  }), /*#__PURE__*/React.createElement("span", null, message));
}
function LoadingOverlay({
  text
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "loader-overlay"
  }, /*#__PURE__*/React.createElement("span", {
    className: "loader dark",
    style: {
      width: 32,
      height: 32,
      borderWidth: 3
    }
  }), /*#__PURE__*/React.createElement("div", {
    className: "text"
  }, text || 'Loading…'));
}
function Toggle({
  value,
  onChange
}) {
  return /*#__PURE__*/React.createElement("button", {
    onClick: () => onChange(!value),
    className: `toggle ${value ? 'on' : 'off'}`
  }, /*#__PURE__*/React.createElement("div", {
    className: "knob"
  }));
}
function NewReportSheet({
  onPick,
  onClose,
  prefill
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "modal-bg",
    onClick: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "modal-sheet",
    onClick: e => e.stopPropagation()
  }, /*#__PURE__*/React.createElement("div", {
    className: "drag-handle"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 18px 10px',
      borderBottom: '1px solid var(--line)'
    }
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: 0,
      fontSize: 18,
      fontWeight: 800,
      color: 'var(--navy)'
    }
  }, "New Report"), /*#__PURE__*/React.createElement("p", {
    style: {
      margin: '4px 0 12px',
      fontSize: 13,
      color: '#94918a'
    }
  }, prefill ? `Starting visit for ${prefill.customerName} — ${prefill.siteName}` : 'Select the type of clean you completed')), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '14px 16px 30px',
      display: 'grid',
      gap: 10
    }
  }, Object.entries(REPORT_TYPES).map(([key, t]) => /*#__PURE__*/React.createElement("button", {
    key: key,
    className: "card card-pressable",
    onClick: () => onPick(key),
    style: {
      padding: 16,
      textAlign: 'left',
      display: 'flex',
      gap: 14,
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 50,
      height: 50,
      borderRadius: 12,
      background: t.accent,
      color: '#fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: t.iconKey,
    size: 28
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 15
    }
  }, t.short), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginTop: 2
    }
  }, t.description)), /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-right",
    size: 20,
    color: "#94918a"
  }))))));
}
/* ════════════════════════════════════════════════════════════════════════════
   PAGE COMPONENTS — Home, Reports, Customers, Settings
   ═════════════════════════════════════════════════════════════════════════ */

/* ── Home ─────────────────────────────────────────────────────────────── */
function Home({
  reports,
  onNewReport,
  onOpenReport,
  onInstall,
  installPrompt,
  settings
}) {
  const now = new Date();
  const h = now.getHours();
  const greeting = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const name = settings.defaultEngineer ? settings.defaultEngineer.split(' ')[0] : 'there';
  const drafts = reports.filter(r => r.status === 'draft').length;
  const complete = reports.filter(r => r.status === 'complete').length;
  const thisMonth = reports.filter(r => {
    const d = new Date(r.cleanDate || r.createdAt);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  const recent = reports.slice(0, 4);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '18px 16px 100px'
    }
  }, installPrompt && /*#__PURE__*/React.createElement("div", {
    className: "install-banner",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 44,
      height: 44,
      borderRadius: 10,
      background: 'var(--gold)',
      color: 'var(--navy)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontWeight: 900,
      fontSize: 20,
      flexShrink: 0
    }
  }, "W"), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 800,
      fontSize: 14,
      color: 'var(--navy)'
    }
  }, "Install App"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: 'var(--amber)',
      marginTop: 2
    }
  }, "Add to home screen for offline access")), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-gold",
    style: {
      padding: '9px 14px',
      fontSize: 13,
      flexShrink: 0
    },
    onClick: onInstall
  }, "Install")), /*#__PURE__*/React.createElement("div", {
    className: "card splash-grad",
    style: {
      marginBottom: 14,
      padding: 20
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      opacity: .7,
      fontWeight: 700,
      letterSpacing: '.06em',
      textTransform: 'uppercase',
      marginBottom: 2
    }
  }, greeting), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 22,
      fontWeight: 800,
      letterSpacing: '-.01em'
    }
  }, name), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      opacity: .75,
      marginTop: 4
    }
  }, settings.companyShort || 'Wycombe FM', " Field Reports"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 20,
      marginTop: 18
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "stat-num",
    style: {
      color: '#fff',
      fontSize: 22
    }
  }, drafts), /*#__PURE__*/React.createElement("div", {
    className: "stat-lbl",
    style: {
      color: 'rgba(255,255,255,.6)'
    }
  }, "Drafts")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "stat-num",
    style: {
      color: '#fff',
      fontSize: 22
    }
  }, complete), /*#__PURE__*/React.createElement("div", {
    className: "stat-lbl",
    style: {
      color: 'rgba(255,255,255,.6)'
    }
  }, "Complete")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "stat-num",
    style: {
      color: 'var(--gold)',
      fontSize: 22
    }
  }, thisMonth), /*#__PURE__*/React.createElement("div", {
    className: "stat-lbl",
    style: {
      color: 'rgba(255,255,255,.6)'
    }
  }, "This Month")))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Start a Report"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 10,
      marginBottom: 18
    }
  }, Object.entries(REPORT_TYPES).map(([key, t]) => /*#__PURE__*/React.createElement("button", {
    key: key,
    className: "card card-pressable",
    onClick: () => onNewReport(key),
    style: {
      padding: 14,
      textAlign: 'left',
      display: 'flex',
      gap: 12,
      alignItems: 'center',
      border: 'none',
      width: '100%',
      font: 'inherit',
      color: 'inherit'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 46,
      height: 46,
      borderRadius: 11,
      background: t.accent,
      color: '#fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: t.iconKey,
    size: 26
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, t.short), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11.5,
      color: '#94918a',
      marginTop: 2
    }
  }, t.description)), /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-right",
    size: 18,
    color: "#94918a"
  })))), recent.length > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Recent"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      padding: 0,
      overflow: 'hidden'
    }
  }, recent.map((r, i) => {
    const t = REPORT_TYPES[r.type];
    return /*#__PURE__*/React.createElement("div", {
      key: r.id
    }, /*#__PURE__*/React.createElement("button", {
      className: "report-row",
      onClick: () => onOpenReport(r),
      style: {
        width: '100%',
        border: 'none',
        font: 'inherit',
        color: 'inherit',
        background: 'transparent'
      }
    }, /*#__PURE__*/React.createElement("div", {
      className: "report-thumb",
      style: {
        background: t?.accent || 'var(--navy)'
      }
    }, /*#__PURE__*/React.createElement(ReportIcon, {
      type: r.type,
      size: 20
    })), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontWeight: 700,
        fontSize: 14,
        marginBottom: 2,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, r.customerName || 'Unnamed Customer'), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 12,
        color: '#94918a',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, r.siteName || r.siteAddress || '—'), /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        marginTop: 4
      }
    }, /*#__PURE__*/React.createElement("span", {
      className: `chip ${r.status === 'complete' ? 'green' : 'amber'}`,
      style: {
        fontSize: 9.5,
        padding: '3px 7px'
      }
    }, r.status === 'complete' ? 'Complete' : 'Draft'), /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 11,
        color: '#94918a'
      }
    }, formatDate(r.cleanDate || r.createdAt))))), i < recent.length - 1 && /*#__PURE__*/React.createElement("div", {
      style: {
        height: 1,
        background: 'var(--line)',
        marginLeft: 72
      }
    }));
  }))), reports.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "empty-state",
    style: {
      marginTop: 30
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "empty-illu"
  }, "\uD83D\uDCCB"), /*#__PURE__*/React.createElement("h3", null, "No reports yet"), /*#__PURE__*/React.createElement("p", null, "Tap a report type above to get started")));
}

/* ── Reports ──────────────────────────────────────────────────────────── */
function Reports({
  reports,
  onOpenReport,
  onDelete,
  onClone,
  settings,
  onNewReport
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({
      msg,
      type
    });
    setTimeout(() => setToast(null), 2400);
  };
  const filtered = useMemo(() => {
    return reports.filter(r => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!(r.customerName || '').toLowerCase().includes(q) && !(r.siteName || '').toLowerCase().includes(q) && !(r.jobId || '').toLowerCase().includes(q)) return false;
      }
      if (dateFrom && (r.cleanDate || r.createdAt) < dateFrom) return false;
      if (dateTo && (r.cleanDate || r.createdAt) > dateTo) return false;
      return true;
    });
  }, [reports, search, typeFilter, dateFrom, dateTo]);
  const handlePDF = async r => {
    setBusy(r.id + '_pdf');
    try {
      const photos = await loadReportPhotos(r.id);
      const doc = await generatePDF(r, photos, settings);
      const name = `${r.jobId || 'WFM'}_${(r.customerName || 'report').replace(/[^a-z0-9]/gi, '_')}.pdf`;
      doc.save(name);
      showToast('PDF saved');
    } catch (e) {
      showToast('PDF failed: ' + e.message, 'error');
    } finally {
      setBusy(null);
    }
  };
  const handleShare = async r => {
    setBusy(r.id + '_share');
    try {
      const photos = await loadReportPhotos(r.id);
      const doc = await generatePDF(r, photos, settings);
      const blob = doc.output('blob');
      const name = `${r.jobId || 'WFM'}_${(r.customerName || 'report').replace(/[^a-z0-9]/gi, '_')}.pdf`;
      const file = new File([blob], name, {
        type: 'application/pdf'
      });
      if (navigator.canShare && navigator.canShare({
        files: [file]
      })) {
        await navigator.share({
          files: [file],
          title: `${name}`
        });
      } else {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch (e) {
      if (e.name !== 'AbortError') showToast('Share failed', 'error');
    } finally {
      setBusy(null);
    }
  };
  const handleEmail = async r => {
    setBusy(r.id + '_mail');
    try {
      const photos = await loadReportPhotos(r.id);
      const doc = await generatePDF(r, photos, settings);
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      const subj = encodeURIComponent(`${r.jobId} – ${r.customerName || 'Cleaning Report'}`);
      const body = encodeURIComponent(`Dear ${r.customerName || 'Customer'},\n\nPlease find attached the ${REPORT_TYPES[r.type]?.label || 'Cleaning Report'} for ${r.siteName || r.siteAddress || 'your site'} completed on ${formatDate(r.cleanDate || r.createdAt)}.\n\nKind regards,\n${settings.companyName || 'Wycombe FM'}`);
      setTimeout(() => {
        window.location.href = `mailto:?subject=${subj}&body=${body}`;
        URL.revokeObjectURL(url);
      }, 800);
    } catch (e) {
      showToast('Error: ' + e.message, 'error');
    } finally {
      setBusy(null);
    }
  };
  const handleDrive = async r => {
    if (!driveConfigured(settings)) {
      showToast('Set up Google Drive in Settings first', 'error');
      return;
    }
    setBusy(r.id + '_drive');
    try {
      const photos = await loadReportPhotos(r.id);
      await uploadReportToDrive(r, photos, settings, m => showToast(m));
      showToast('Saved to Google Drive ✓');
    } catch (e) {
      showToast('Drive: ' + e.message, 'error');
    } finally {
      setBusy(null);
    }
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      position: 'relative'
    }
  }, toast && /*#__PURE__*/React.createElement(Toast, {
    message: toast.msg,
    type: toast.type
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 16px 10px',
      background: '#fff',
      borderBottom: '1px solid var(--line)',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "field-icon-wrap",
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "field-icon"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "search",
    size: 16
  })), /*#__PURE__*/React.createElement("input", {
    value: search,
    onChange: e => setSearch(e.target.value),
    placeholder: "Search customer, site, job ID\u2026",
    style: {
      paddingLeft: 40
    }
  })), /*#__PURE__*/React.createElement("div", {
    className: "seg",
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: typeFilter === 'all' ? 'active' : '',
    onClick: () => setTypeFilter('all')
  }, "All"), /*#__PURE__*/React.createElement("button", {
    className: typeFilter === 'ductwork_pcr' ? 'active' : '',
    onClick: () => setTypeFilter('ductwork_pcr')
  }, "DPCR"), /*#__PURE__*/React.createElement("button", {
    className: typeFilter === 'canopy_clean' ? 'active' : '',
    onClick: () => setTypeFilter('canopy_clean')
  }, "CCR"), /*#__PURE__*/React.createElement("button", {
    className: typeFilter === 'kitchen_deep' ? 'active' : '',
    onClick: () => setTypeFilter('kitchen_deep')
  }, "KDC")), /*#__PURE__*/React.createElement("div", {
    className: "date-range"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "From"), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: dateFrom,
    onChange: e => setDateFrom(e.target.value)
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "To"), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: dateTo,
    onChange: e => setDateTo(e.target.value)
  })))), /*#__PURE__*/React.createElement("div", {
    className: "scroll-area",
    style: {
      padding: '10px 16px 80px'
    }
  }, filtered.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "empty-state"
  }, /*#__PURE__*/React.createElement("div", {
    className: "empty-illu"
  }, "\uD83D\uDD0D"), /*#__PURE__*/React.createElement("h3", null, "No reports found"), /*#__PURE__*/React.createElement("p", null, reports.length === 0 ? 'Start a new report using the + button' : 'Try adjusting your filters')), filtered.map(r => {
    const t = REPORT_TYPES[r.type];
    const isOpen = expanded === r.id;
    const isBusy = id => busy === r.id + '_' + id;
    return /*#__PURE__*/React.createElement("div", {
      key: r.id,
      className: "card",
      style: {
        marginBottom: 10,
        padding: 0,
        overflow: 'hidden'
      }
    }, /*#__PURE__*/React.createElement("button", {
      className: "report-row",
      onClick: () => setExpanded(isOpen ? null : r.id),
      style: {
        width: '100%',
        border: 'none',
        font: 'inherit',
        color: 'inherit',
        background: 'transparent'
      }
    }, /*#__PURE__*/React.createElement("div", {
      className: "report-thumb",
      style: {
        background: t?.accent || 'var(--navy)'
      }
    }, /*#__PURE__*/React.createElement(ReportIcon, {
      type: r.type,
      size: 20
    })), /*#__PURE__*/React.createElement("div", {
      style: {
        flex: 1,
        minWidth: 0
      }
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontWeight: 700,
        fontSize: 14,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        marginBottom: 2
      }
    }, r.customerName || 'Unnamed Customer'), /*#__PURE__*/React.createElement("div", {
      style: {
        fontSize: 12,
        color: '#94918a',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }
    }, r.siteName || r.siteAddress || 'No site'), /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        marginTop: 4
      }
    }, /*#__PURE__*/React.createElement("span", {
      className: `chip ${r.status === 'complete' ? 'green' : 'amber'}`,
      style: {
        fontSize: 9.5,
        padding: '3px 7px'
      }
    }, r.status === 'complete' ? 'Complete' : 'Draft'), /*#__PURE__*/React.createElement("span", {
      className: "chip navy",
      style: {
        fontSize: 9.5,
        padding: '3px 7px'
      }
    }, r.jobId || '—'), /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 11,
        color: '#94918a',
        alignSelf: 'center'
      }
    }, formatDate(r.cleanDate || r.createdAt)))), /*#__PURE__*/React.createElement(Icon, {
      name: isOpen ? 'arrow-left' : 'arrow-right',
      size: 18,
      color: "#94918a"
    })), isOpen && /*#__PURE__*/React.createElement("div", {
      className: "row-actions"
    }, /*#__PURE__*/React.createElement("button", {
      className: "a-pdf",
      onClick: () => handlePDF(r)
    }, isBusy('pdf') ? /*#__PURE__*/React.createElement("span", {
      className: "loader dark"
    }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
      name: "pdf",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "PDF"))), /*#__PURE__*/React.createElement("button", {
      className: "a-mail",
      onClick: () => handleEmail(r)
    }, isBusy('mail') ? /*#__PURE__*/React.createElement("span", {
      className: "loader dark"
    }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
      name: "mail",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "Email"))), /*#__PURE__*/React.createElement("button", {
      className: "a-share",
      onClick: () => handleShare(r)
    }, isBusy('share') ? /*#__PURE__*/React.createElement("span", {
      className: "loader dark"
    }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
      name: "share",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "Share"))), /*#__PURE__*/React.createElement("button", {
      className: "a-mail",
      onClick: () => handleDrive(r)
    }, isBusy('drive') ? /*#__PURE__*/React.createElement("span", {
      className: "loader dark"
    }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
      name: "cloud-on",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "Drive"))), /*#__PURE__*/React.createElement("button", {
      className: "a-clone",
      onClick: () => {
        onClone(r);
        setExpanded(null);
        vibrate(30);
      }
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "copy",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "Clone")), /*#__PURE__*/React.createElement("button", {
      className: "a-delete",
      onClick: () => setConfirmDelete(r)
    }, /*#__PURE__*/React.createElement(Icon, {
      name: "trash",
      size: 15
    }), /*#__PURE__*/React.createElement("span", null, "Delete"))));
  })), /*#__PURE__*/React.createElement("button", {
    className: "fab",
    onClick: () => onNewReport(null),
    style: {
      bottom: 'calc(84px + var(--sab))'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "plus",
    size: 28
  })), confirmDelete && /*#__PURE__*/React.createElement(ConfirmModal, {
    title: "Delete Report",
    message: `Delete ${confirmDelete.jobId} for ${confirmDelete.customerName || 'this customer'}? This cannot be undone.`,
    confirmLabel: "Delete",
    destructive: true,
    onConfirm: async () => {
      await onDelete(confirmDelete.id);
      setConfirmDelete(null);
      setExpanded(null);
      showToast('Report deleted');
    },
    onCancel: () => setConfirmDelete(null)
  }));
}

/* ── Customers ────────────────────────────────────────────────────────── */
function Customers({
  customers,
  onNewVisit
}) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    if (!search) return customers;
    const q = search.toLowerCase();
    return customers.filter(c => (c.customerName || '').toLowerCase().includes(q) || (c.siteName || '').toLowerCase().includes(q) || (c.siteAddress || '').toLowerCase().includes(q));
  }, [customers, search]);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      height: '100%'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '12px 16px',
      background: '#fff',
      borderBottom: '1px solid var(--line)',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "field-icon-wrap"
  }, /*#__PURE__*/React.createElement("div", {
    className: "field-icon"
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "search",
    size: 16
  })), /*#__PURE__*/React.createElement("input", {
    value: search,
    onChange: e => setSearch(e.target.value),
    placeholder: "Search customers\u2026",
    style: {
      paddingLeft: 40
    }
  }))), /*#__PURE__*/React.createElement("div", {
    className: "scroll-area",
    style: {
      padding: '10px 16px 30px'
    }
  }, filtered.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "empty-state"
  }, /*#__PURE__*/React.createElement("div", {
    className: "empty-illu"
  }, "\uD83D\uDC65"), /*#__PURE__*/React.createElement("h3", null, search ? 'No matches' : 'No customers yet'), /*#__PURE__*/React.createElement("p", null, search ? 'Try a different name' : 'Complete a report and the customer will be saved here')), filtered.map(c => /*#__PURE__*/React.createElement("div", {
    key: c.id,
    className: "card",
    style: {
      marginBottom: 10,
      padding: 0,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 15,
      marginBottom: 2
    }
  }, c.customerName), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a'
    }
  }, c.siteName || c.siteAddress || 'No site recorded'), c.sitePostcode && /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11.5,
      color: '#94918a',
      marginTop: 2
    }
  }, c.sitePostcode), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      marginTop: 8,
      flexWrap: 'wrap',
      alignItems: 'center'
    }
  }, c.lastVisit && /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 11,
      color: '#94918a'
    }
  }, "Last visit: ", formatDate(c.lastVisit)), c.visitCount > 1 && /*#__PURE__*/React.createElement("span", {
    className: "chip navy",
    style: {
      fontSize: 9.5,
      padding: '3px 7px'
    }
  }, c.visitCount, " visits"))), /*#__PURE__*/React.createElement("div", {
    style: {
      borderTop: '1px solid var(--line)',
      display: 'flex'
    }
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => onNewVisit(c),
    style: {
      flex: 1,
      padding: '12px 14px',
      fontSize: 13,
      fontWeight: 700,
      color: 'var(--navy)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      background: '#fff',
      border: 'none',
      cursor: 'pointer'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "plus",
    size: 16
  }), "New Visit"), c.siteTel && /*#__PURE__*/React.createElement("a", {
    href: `tel:${c.siteTel}`,
    style: {
      flex: 1,
      padding: '12px 14px',
      fontSize: 13,
      fontWeight: 700,
      color: 'var(--green)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderLeft: '1px solid var(--line)',
      textDecoration: 'none'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "map-pin",
    size: 16
  }), "Call"))))));
}

/* ── Settings ─────────────────────────────────────────────────────────── */
function Settings({
  settings,
  onSave,
  reports,
  customers
}) {
  const [form, setForm] = useState({
    ...settings
  });
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveOk, setDriveOk] = useState(driveConnected());

  // Pre-fill the Client ID field with the built-in one if the user hasn't set their own
  useEffect(() => {
    if (!form.googleClientId && typeof BUILTIN_GOOGLE_CLIENT_ID !== 'undefined') {
      setForm(f => ({
        ...f,
        googleClientId: BUILTIN_GOOGLE_CLIENT_ID
      }));
    }
  }, []);
  const showToast = (msg, type = 'success') => {
    setToast({
      msg,
      type
    });
    setTimeout(() => setToast(null), 2400);
  };
  const connectDrive = async () => {
    const cid = driveClientId(form);
    if (!cid) {
      showToast('Enter your Google Client ID first', 'error');
      return;
    }
    // persist settings so the client ID is available app-wide before connecting
    onSave({
      ...form
    });
    setDriveBusy(true);
    try {
      await driveGetToken(cid, true);
      setDriveOk(true);
      showToast('Google Drive connected ✓');
    } catch (e) {
      showToast('Connect failed: ' + e.message, 'error');
    } finally {
      setDriveBusy(false);
    }
  };
  const disconnectDrive = () => {
    driveSignOut();
    setDriveOk(false);
    showToast('Disconnected from Google Drive');
  };
  const set = (k, v) => setForm(f => ({
    ...f,
    [k]: v
  }));
  const handleSave = () => {
    onSave(form);
    setSaved(true);
    showToast('Settings saved');
    setTimeout(() => setSaved(false), 2000);
  };
  const exportBackup = async () => {
    try {
      const allPhotos = {};
      for (const r of reports) {
        const p = await loadReportPhotos(r.id);
        if (Object.keys(p).length > 0) allPhotos[r.id] = p;
      }
      const blob = new Blob([JSON.stringify({
        version: '1.2',
        exportedAt: new Date().toISOString(),
        settings: form,
        reports,
        customers,
        photos: allPhotos
      }, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `WFM_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast('Backup exported');
    } catch (e) {
      showToast('Export failed: ' + e.message, 'error');
    }
  };
  const importBackup = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data.reports) throw new Error('Invalid backup file');
        // restore reports
        const existing = load(STORAGE.REPORTS, []);
        const existIds = new Set(existing.map(r => r.id));
        const merged = [...existing, ...data.reports.filter(r => !existIds.has(r.id))];
        save(STORAGE.REPORTS, merged);
        // restore photos
        if (data.photos) {
          for (const [rid, photos] of Object.entries(data.photos)) {
            await saveReportPhotos(rid, photos);
          }
        }
        // restore customers
        if (data.customers) {
          save(STORAGE.CUSTOMERS, data.customers);
        }
        showToast(`Imported ${data.reports.length} reports. Reload to see changes.`);
      } catch (e) {
        showToast('Import failed: ' + e.message, 'error');
      }
    };
    input.click();
  };
  const wipeData = async () => {
    try {
      const keys = await dbListKeys();
      for (const k of keys) await dbDelete(k);
      [STORAGE.REPORTS, STORAGE.CUSTOMERS, STORAGE.COUNTER].forEach(k => localStorage.removeItem(k));
      showToast('All data wiped. Reloading…');
      setTimeout(() => window.location.reload(), 1800);
    } catch (e) {
      showToast('Wipe failed', 'error');
    }
    setConfirmWipe(false);
  };
  const Field = ({
    label,
    name,
    placeholder,
    type = 'text'
  }) => /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, label), /*#__PURE__*/React.createElement("input", {
    type: type,
    value: form[name] || '',
    onChange: e => set(name, e.target.value),
    placeholder: placeholder || ''
  }));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '18px 16px 100px'
    }
  }, toast && /*#__PURE__*/React.createElement(Toast, {
    message: toast.msg,
    type: toast.type
  }), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Company Branding"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Company Name",
    name: "companyName"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Short Name",
    name: "companyShort",
    placeholder: "e.g. Wycombe FM"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Address",
    name: "companyAddress"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Phone",
    name: "companyTel",
    type: "tel"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Email",
    name: "companyEmail",
    type: "email"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Website",
    name: "companyWebsite"
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Engineer Defaults"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Default Engineer Name",
    name: "defaultEngineer",
    placeholder: "Your name"
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Preferences"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, "Haptic Feedback"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginTop: 2
    }
  }, "Vibrate on button taps")), /*#__PURE__*/React.createElement(Toggle, {
    value: form.haptics,
    onChange: v => set('haptics', v)
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, "GPS on New Report"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginTop: 2
    }
  }, "Auto-capture location when starting a report")), /*#__PURE__*/React.createElement(Toggle, {
    value: form.gpsCapture,
    onChange: v => set('gpsCapture', v)
  }))), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary btn-block",
    onClick: handleSave,
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check",
    size: 18
  }), saved ? 'Saved!' : 'Save Settings'), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Google Drive"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      marginBottom: 12
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 40,
      height: 40,
      borderRadius: 10,
      background: driveOk ? 'var(--green-soft)' : '#eef1f6',
      color: driveOk ? 'var(--green)' : 'var(--navy)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: driveOk ? 'cloud-on' : 'cloud-off',
    size: 22
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, driveOk ? 'Connected' : 'Not connected'), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a'
    }
  }, "Auto-save reports & photos to your Drive"))), /*#__PURE__*/React.createElement("label", null, "Google OAuth Client ID"), /*#__PURE__*/React.createElement("input", {
    value: form.googleClientId || '',
    onChange: e => set('googleClientId', e.target.value),
    placeholder: "xxxxxxxx.apps.googleusercontent.com",
    style: {
      marginBottom: 6,
      fontSize: 13
    }
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11.5,
      color: '#94918a',
      marginBottom: 12,
      lineHeight: 1.4
    }
  }, "Create a free Client ID at ", /*#__PURE__*/React.createElement("b", null, "console.cloud.google.com"), " \u2192 APIs & Services \u2192 Credentials \u2192 OAuth client ID (Web). Add ", /*#__PURE__*/React.createElement("b", null, "https://wycombefm-reports.surge.sh"), " as an authorised JavaScript origin, then paste the ID here."), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      marginBottom: 14
    }
  }, !driveOk ? /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary",
    style: {
      flex: 1
    },
    onClick: connectDrive,
    disabled: driveBusy
  }, driveBusy ? /*#__PURE__*/React.createElement("span", {
    className: "loader"
  }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
    name: "cloud-on",
    size: 16
  }), "Connect Google Drive")) : /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary",
    style: {
      flex: 1
    },
    onClick: disconnectDrive
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "cloud-off",
    size: 16
  }), "Disconnect")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderTop: '1px solid var(--line)',
      paddingTop: 14
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, "Auto-upload on complete"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginTop: 2
    }
  }, "Send the PDF + photos to Drive when a report is completed")), /*#__PURE__*/React.createElement(Toggle, {
    value: form.driveAutoUpload,
    onChange: v => {
      set('driveAutoUpload', v);
      onSave({
        ...form,
        driveAutoUpload: v
      });
    }
  }))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Data"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18,
      padding: 0,
      overflow: 'hidden'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14,
      borderBottom: '1px solid var(--line)',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, "Reports"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a'
    }
  }, reports.length, " total, ", reports.filter(r => r.status === 'draft').length, " drafts")), /*#__PURE__*/React.createElement("span", {
    className: "chip navy"
  }, reports.length)), /*#__PURE__*/React.createElement("div", {
    style: {
      padding: 14,
      borderBottom: '1px solid var(--line)',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14
    }
  }, "Customers"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a'
    }
  }, "Saved from completed reports")), /*#__PURE__*/React.createElement("span", {
    className: "chip navy"
  }, customers.length)), /*#__PURE__*/React.createElement("button", {
    onClick: exportBackup,
    style: {
      display: 'flex',
      width: '100%',
      padding: 14,
      alignItems: 'center',
      gap: 10,
      borderBottom: '1px solid var(--line)',
      background: 'none',
      font: 'inherit',
      color: 'var(--navy)',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize: 14
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "download",
    size: 18
  }), " Export Backup (JSON)"), /*#__PURE__*/React.createElement("button", {
    onClick: importBackup,
    style: {
      display: 'flex',
      width: '100%',
      padding: 14,
      alignItems: 'center',
      gap: 10,
      borderBottom: '1px solid var(--line)',
      background: 'none',
      font: 'inherit',
      color: 'var(--navy)',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize: 14
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "share",
    size: 18
  }), " Import Backup (JSON)"), /*#__PURE__*/React.createElement("button", {
    onClick: () => setConfirmWipe(true),
    style: {
      display: 'flex',
      width: '100%',
      padding: 14,
      alignItems: 'center',
      gap: 10,
      background: 'none',
      font: 'inherit',
      color: 'var(--red)',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize: 14
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "trash",
    size: 18
  }), " Wipe All Data")), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "About"), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      textAlign: 'center',
      padding: 24
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      width: 52,
      height: 52,
      borderRadius: 13,
      background: 'var(--navy)',
      color: 'var(--gold)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontWeight: 900,
      fontSize: 24,
      margin: '0 auto 10px'
    }
  }, "W"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 800,
      fontSize: 15,
      color: 'var(--navy)'
    }
  }, form.companyName || 'Wycombe FM'), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginTop: 4
    }
  }, "Cleaning Reports v1.2"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11,
      color: '#94918a',
      marginTop: 2
    }
  }, "wycombefm.co.uk"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      color: '#94918a',
      marginTop: 10
    }
  }, "TR19-compliant \u2022 Offline-first \u2022 PWA")), confirmWipe && /*#__PURE__*/React.createElement(ConfirmModal, {
    title: "Wipe All Data",
    message: "This will permanently delete all reports, customers and photos. This CANNOT be undone. Export a backup first.",
    confirmLabel: "Wipe Everything",
    destructive: true,
    onConfirm: wipeData,
    onCancel: () => setConfirmWipe(false)
  }));
}
/* ════════════════════════════════════════════════════════════════════════════
   REPORT ROW — shared list item used in Home + Reports
   ═════════════════════════════════════════════════════════════════════════ */
function ReportRow({
  report,
  onClick
}) {
  const t = REPORT_TYPES[report.type];
  return /*#__PURE__*/React.createElement("button", {
    className: "report-row",
    onClick: onClick,
    style: {
      width: '100%',
      border: 'none',
      font: 'inherit',
      color: 'inherit',
      background: 'transparent'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "report-thumb",
    style: {
      background: t?.accent || 'var(--navy)'
    }
  }, /*#__PURE__*/React.createElement(ReportIcon, {
    type: report.type,
    size: 20
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1,
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 14,
      marginBottom: 2,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, report.customerName || 'Unnamed Customer'), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }, report.siteName || report.siteAddress || '—'), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 6,
      alignItems: 'center',
      marginTop: 4
    }
  }, /*#__PURE__*/React.createElement("span", {
    className: `chip ${report.status === 'complete' ? 'green' : 'amber'}`,
    style: {
      fontSize: 9.5,
      padding: '3px 7px'
    }
  }, report.status === 'complete' ? 'Complete' : 'Draft'), /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 11,
      color: '#94918a'
    }
  }, formatDate(report.cleanDate || report.createdAt)), report.jobId && /*#__PURE__*/React.createElement("span", {
    className: "chip navy",
    style: {
      fontSize: 9.5,
      padding: '3px 7px'
    }
  }, report.jobId))), /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-right",
    size: 18,
    color: "#94918a"
  }));
}

/* ════════════════════════════════════════════════════════════════════════════
   WIZARD STEP COMPONENTS
   ═════════════════════════════════════════════════════════════════════════ */

function StepCustomer({
  report,
  onChange,
  customers
}) {
  const [showSuggest, setShowSuggest] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const suggestions = useMemo(() => {
    if (!report.customerName || report.customerName.length < 2) return [];
    const q = report.customerName.toLowerCase();
    return customers.filter(c => (c.customerName || '').toLowerCase().includes(q)).slice(0, 6);
  }, [report.customerName, customers]);
  const fillFromCustomer = c => {
    onChange({
      customerName: c.customerName,
      siteName: c.siteName || '',
      siteAddress: c.siteAddress || '',
      sitePostcode: c.sitePostcode || '',
      siteTel: c.siteTel || ''
    });
    setShowSuggest(false);
  };
  const captureGPS = () => {
    if (!navigator.geolocation) {
      alert('GPS not available');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(pos => {
      onChange({
        gpsLat: pos.coords.latitude.toFixed(5),
        gpsLng: pos.coords.longitude.toFixed(5)
      });
      setGpsLoading(false);
      vibrate(30);
    }, () => {
      setGpsLoading(false);
    }, {
      enableHighAccuracy: true,
      timeout: 10000
    });
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      position: 'relative',
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Customer / Company Name *"), /*#__PURE__*/React.createElement("input", {
    value: report.customerName || '',
    onChange: e => {
      onChange({
        customerName: e.target.value
      });
      setShowSuggest(true);
    },
    onFocus: () => setShowSuggest(true),
    onBlur: () => setTimeout(() => setShowSuggest(false), 200),
    placeholder: "e.g. Nando's Kingston Centre"
  }), showSuggest && suggestions.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "suggest-list"
  }, suggestions.map((c, i) => /*#__PURE__*/React.createElement("button", {
    key: i,
    onMouseDown: () => fillFromCustomer(c)
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 13
    }
  }, c.customerName), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 11.5,
      color: '#94918a',
      marginTop: 2
    }
  }, c.siteName || c.siteAddress || ''))))), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Site Manager / Contact Name"), /*#__PURE__*/React.createElement("input", {
    value: report.siteManagerName || '',
    onChange: e => onChange({
      siteManagerName: e.target.value
    }),
    placeholder: "e.g. Jane Smith"
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title",
    style: {
      marginTop: 20
    }
  }, "Site Details"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Site / Premises Name"), /*#__PURE__*/React.createElement("input", {
    value: report.siteName || '',
    onChange: e => onChange({
      siteName: e.target.value
    }),
    placeholder: "e.g. Kitchen Extract System"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Site Address"), /*#__PURE__*/React.createElement("input", {
    value: report.siteAddress || '',
    onChange: e => onChange({
      siteAddress: e.target.value
    }),
    placeholder: "Street address"
  })), /*#__PURE__*/React.createElement("div", {
    className: "row2",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Postcode"), /*#__PURE__*/React.createElement("input", {
    value: report.sitePostcode || '',
    onChange: e => onChange({
      sitePostcode: e.target.value
    }),
    placeholder: "HP11 2TE",
    style: {
      textTransform: 'uppercase'
    }
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Site Telephone"), /*#__PURE__*/React.createElement("input", {
    type: "tel",
    value: report.siteTel || '',
    onChange: e => onChange({
      siteTel: e.target.value
    }),
    placeholder: "01494\u2026"
  }))), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 8,
      alignItems: 'center',
      marginBottom: 18
    }
  }, report.gpsLat && report.gpsLng && /*#__PURE__*/React.createElement("span", {
    className: "chip green",
    style: {
      fontSize: 11
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "map-pin",
    size: 12
  }), report.gpsLat, ", ", report.gpsLng), /*#__PURE__*/React.createElement("button", {
    onClick: captureGPS,
    className: "btn btn-secondary",
    style: {
      padding: '10px 14px',
      fontSize: 13
    }
  }, gpsLoading ? /*#__PURE__*/React.createElement("span", {
    className: "loader dark"
  }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
    name: "map-pin",
    size: 16
  }), "Capture GPS"))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Auditor Coding"), /*#__PURE__*/React.createElement("div", {
    className: "access-grid",
    style: {
      marginBottom: 14
    }
  }, ACCESS_CODES.map(a => /*#__PURE__*/React.createElement("button", {
    key: a.code,
    className: `access-pill ${report.coding === a.code ? 'active' : ''}`,
    onClick: () => onChange({
      coding: a.code
    }),
    title: a.hint
  }, a.code))), report.coding && /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: '#94918a',
      marginBottom: 14,
      padding: '8px 12px',
      background: '#faf8f2',
      borderRadius: 8
    }
  }, ACCESS_CODES.find(a => a.code === report.coding)?.hint), /*#__PURE__*/React.createElement("div", {
    className: "row2"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "% Area Cleaned"), /*#__PURE__*/React.createElement("input", {
    value: report.percentageCleaned || '',
    onChange: e => onChange({
      percentageCleaned: e.target.value
    }),
    placeholder: "100"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Clean Frequency"), /*#__PURE__*/React.createElement("select", {
    value: report.cleanFrequency || '',
    onChange: e => onChange({
      cleanFrequency: e.target.value
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Select\u2026"), /*#__PURE__*/React.createElement("option", null, "Monthly"), /*#__PURE__*/React.createElement("option", null, "Quarterly"), /*#__PURE__*/React.createElement("option", null, "6-Monthly"), /*#__PURE__*/React.createElement("option", null, "Annual"), /*#__PURE__*/React.createElement("option", null, "One-off")))));
}
function StepVisit({
  report,
  onChange,
  settings
}) {
  const addOperative = () => {
    const ops = [...(report.operatives || ['']), ''];
    if (ops.length <= 6) onChange({
      operatives: ops
    });
  };
  const removeOperative = i => {
    const ops = report.operatives.filter((_, idx) => idx !== i);
    onChange({
      operatives: ops.length ? ops : ['']
    });
  };
  const setOperative = (i, v) => {
    const ops = [...(report.operatives || [''])];
    ops[i] = v;
    onChange({
      operatives: ops
    });
  };
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "row2",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Job ID"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    value: report.jobId || '',
    onChange: e => onChange({
      jobId: e.target.value
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Order ID"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    value: report.orderId || '',
    onChange: e => onChange({
      orderId: e.target.value
    })
  }))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Operatives"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'grid',
      gap: 8,
      marginBottom: 14
    }
  }, (report.operatives || ['']).map((op, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "op-chip"
  }, /*#__PURE__*/React.createElement("input", {
    value: op,
    onChange: e => setOperative(i, e.target.value),
    placeholder: `Operative ${i + 1}${i === 0 ? ' (required)' : ''}`,
    style: {
      border: 'none',
      padding: 0,
      background: 'transparent',
      fontWeight: i === 0 ? 700 : 400
    }
  }), i > 0 && /*#__PURE__*/React.createElement("button", {
    className: "op-chip-x",
    onClick: () => removeOperative(i)
  }, "\xD7"))), (report.operatives || []).length < 6 && /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary",
    onClick: addOperative,
    style: {
      padding: '11px 14px',
      fontSize: 13
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "plus",
    size: 16
  }), "Add Operative")), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Dates & Times"), /*#__PURE__*/React.createElement("div", {
    className: "row2",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Clean Date"), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: report.cleanDate || '',
    onChange: e => onChange({
      cleanDate: e.target.value
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Report Date"), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: report.reportDate || '',
    onChange: e => onChange({
      reportDate: e.target.value
    })
  }))), /*#__PURE__*/React.createElement("div", {
    className: "row2"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Arrival Time"), /*#__PURE__*/React.createElement("input", {
    type: "time",
    value: report.arrivalTime || '',
    onChange: e => onChange({
      arrivalTime: e.target.value
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Departure Time"), /*#__PURE__*/React.createElement("input", {
    type: "time",
    value: report.departureTime || '',
    onChange: e => onChange({
      departureTime: e.target.value
    })
  }))));
}
function StepGrease({
  report,
  onChange
}) {
  const set = (locKey, field, val) => {
    const gr = {
      ...report.greaseReadings,
      [locKey]: {
        ...report.greaseReadings[locKey],
        [field]: val
      }
    };
    onChange({
      greaseReadings: gr
    });
  };
  const avgBefore = avgMicrons(report, 'before');
  const avgAfter = avgMicrons(report, 'after');
  const over500 = anyReadingOver500(report);
  const isInspection = report.type === 'kitchen_inspection';
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Perceived Grease Level"), /*#__PURE__*/React.createElement("div", {
    className: "pill-grid"
  }, ['Low', 'Medium', 'High', 'Very High'].map(l => /*#__PURE__*/React.createElement("button", {
    key: l,
    className: `pill ${report.perceivedGrease === l ? 'active' : ''} ${l === 'High' || l === 'Very High' ? 'danger' : l === 'Low' ? 'good' : ''}`,
    onClick: () => onChange({
      perceivedGrease: l
    })
  }, l)))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, isInspection ? 'Grease Deposit Survey (μm)' : 'Wet Film Thickness (μm)'), /*#__PURE__*/React.createElement("div", {
    className: "fg"
  }, GREASE_LOCATIONS.map(loc => /*#__PURE__*/React.createElement("div", {
    key: loc.key,
    className: "grease-card"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700,
      fontSize: 13,
      marginBottom: 10,
      color: 'var(--navy)'
    }
  }, loc.label), isInspection ? /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement("label", null, "Reading (\u03BCm)"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    type: "number",
    min: "0",
    step: "1",
    value: report.greaseReadings?.[loc.key]?.before || '',
    onChange: e => set(loc.key, 'before', e.target.value),
    placeholder: "Enter measured microns\u2026"
  })) : /*#__PURE__*/React.createElement("div", {
    className: "row2",
    style: {
      marginBottom: 8
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    style: {
      color: 'var(--red)'
    }
  }, "Before"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    type: "number",
    min: "0",
    step: "1",
    value: report.greaseReadings?.[loc.key]?.before || '',
    onChange: e => set(loc.key, 'before', e.target.value),
    placeholder: "\u03BCm"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    style: {
      color: 'var(--green)'
    }
  }, "After"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    type: "number",
    min: "0",
    step: "1",
    value: report.greaseReadings?.[loc.key]?.after || '',
    onChange: e => set(loc.key, 'after', e.target.value),
    placeholder: "\u03BCm",
    style: {
      borderColor: parseFloat(report.greaseReadings?.[loc.key]?.after) >= 50 ? 'var(--red)' : parseFloat(report.greaseReadings?.[loc.key]?.after) > 0 ? 'var(--green)' : undefined
    }
  }))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Comments"), /*#__PURE__*/React.createElement("input", {
    value: report.greaseReadings?.[loc.key]?.comments || '',
    onChange: e => set(loc.key, 'comments', e.target.value),
    placeholder: "Optional\u2026"
  }))))), isInspection ? /*#__PURE__*/React.createElement("div", {
    className: "micron-summary",
    style: {
      gridTemplateColumns: '1fr'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "micron-box before",
    style: {
      background: '#dde6f5',
      color: 'var(--navy)'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "v"
  }, avgBefore, "\u03BCm"), /*#__PURE__*/React.createElement("div", {
    className: "l"
  }, "Average Reading"))) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "micron-summary"
  }, /*#__PURE__*/React.createElement("div", {
    className: "micron-box before"
  }, /*#__PURE__*/React.createElement("div", {
    className: "v"
  }, avgBefore, "\u03BCm"), /*#__PURE__*/React.createElement("div", {
    className: "l"
  }, "Avg Before")), /*#__PURE__*/React.createElement("div", {
    className: "micron-box after"
  }, /*#__PURE__*/React.createElement("div", {
    className: "v"
  }, avgAfter, "\u03BCm"), /*#__PURE__*/React.createElement("div", {
    className: "l"
  }, "Avg After (TR19 \u226450\u03BCm)"))), parseFloat(avgAfter) >= 50 && /*#__PURE__*/React.createElement("div", {
    className: "chip red",
    style: {
      marginTop: 12,
      width: '100%',
      justifyContent: 'center',
      padding: '10px 0',
      borderRadius: 8,
      fontSize: 12
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 14
  }), "\u26A0 Post-clean average \u226550\u03BCm \u2014 does not meet TR19 grease standard"), parseFloat(avgAfter) > 0 && parseFloat(avgAfter) < 50 && /*#__PURE__*/React.createElement("div", {
    className: "chip green",
    style: {
      marginTop: 12,
      width: '100%',
      justifyContent: 'center',
      padding: '10px 0',
      borderRadius: 8,
      fontSize: 12
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check-circle",
    size: 14
  }), "Post-clean average below 50\u03BCm \u2014 TR19 compliant")));
}
function StepPhotos({
  report,
  photos,
  onPhotosChange,
  onChange
}) {
  const [viewer, setViewer] = useState(null);
  const sections = PHOTO_SECTIONS[report.type] || [];
  const singlePhoto = SINGLE_PHOTO_TYPES.includes(report.type);
  const setSection = (sectionKey, which, arr) => {
    const current = photos[sectionKey] || {
      before: [],
      after: []
    };
    if (which === 'schematic') {
      onPhotosChange({
        ...photos,
        [sectionKey]: arr
      });
    } else {
      onPhotosChange({
        ...photos,
        [sectionKey]: {
          ...current,
          [which]: arr
        }
      });
    }
  };
  const setNote = (sectionKey, text) => {
    onChange && onChange({
      photoNotes: {
        ...(report.photoNotes || {}),
        [sectionKey]: text
      }
    });
  };
  const sectionPhotos = key => photos[key] || {
    before: [],
    after: []
  };
  const total = countPhotos(photos);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 12,
      color: '#94918a'
    }
  }, "Tap photos to view full-screen"), total > 0 && /*#__PURE__*/React.createElement("span", {
    className: "chip navy"
  }, total, " photo", total !== 1 ? 's' : '')), sections.map(sec => {
    const sp = sectionPhotos(sec.key);
    if (singlePhoto) {
      const single = Array.isArray(sp.single) ? sp.single : [];
      return /*#__PURE__*/React.createElement("div", {
        key: sec.key,
        className: "photo-section"
      }, /*#__PURE__*/React.createElement("h4", null, sec.label, single.length > 0 && /*#__PURE__*/React.createElement("span", {
        className: "ph-count"
      }, single.length)), /*#__PURE__*/React.createElement(PhotoCapture, {
        photos: single,
        onChange: arr => setSection(sec.key, 'single', arr),
        multiple: false,
        label: "Photo",
        onView: (p, i) => setViewer({
          photos: p,
          index: i
        })
      }), /*#__PURE__*/React.createElement("div", {
        style: {
          marginTop: 10
        }
      }, /*#__PURE__*/React.createElement("label", null, "Description"), /*#__PURE__*/React.createElement("textarea", {
        value: report.photoNotes?.[sec.key] || '',
        onChange: e => setNote(sec.key, e.target.value),
        placeholder: `Notes for ${sec.label}…`,
        style: {
          minHeight: 60
        }
      })));
    }
    return /*#__PURE__*/React.createElement("div", {
      key: sec.key,
      className: "photo-section"
    }, /*#__PURE__*/React.createElement("h4", null, sec.label, (sp.before?.length || 0) + (sp.after?.length || 0) > 0 && /*#__PURE__*/React.createElement("span", {
      className: "ph-count"
    }, (sp.before?.length || 0) + (sp.after?.length || 0))), /*#__PURE__*/React.createElement(PhotoCapture, {
      photos: sp.before,
      onChange: arr => setSection(sec.key, 'before', arr),
      label: "Before",
      onView: (p, i) => setViewer({
        photos: p,
        index: i
      })
    }), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 10
      }
    }, /*#__PURE__*/React.createElement(PhotoCapture, {
      photos: sp.after,
      onChange: arr => setSection(sec.key, 'after', arr),
      label: "After",
      onView: (p, i) => setViewer({
        photos: p,
        index: i
      })
    })));
  }), /*#__PURE__*/React.createElement("div", {
    className: "photo-section"
  }, /*#__PURE__*/React.createElement("h4", null, /*#__PURE__*/React.createElement(Icon, {
    name: "image",
    size: 14
  }), "Schematic / System Diagram"), /*#__PURE__*/React.createElement(PhotoCapture, {
    photos: Array.isArray(photos.schematic) ? photos.schematic : [],
    onChange: arr => onPhotosChange({
      ...photos,
      schematic: arr
    }),
    multiple: false,
    onView: (p, i) => setViewer({
      photos: p,
      index: i
    })
  })), /*#__PURE__*/React.createElement("div", {
    className: "photo-section",
    style: {
      borderColor: 'var(--amber-soft)',
      background: 'linear-gradient(180deg,#fbeacb55,#faf8f2)'
    }
  }, /*#__PURE__*/React.createElement("h4", null, /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 14
  }), "No Access Areas", (Array.isArray(photos.noAccess) ? photos.noAccess.length : 0) > 0 && /*#__PURE__*/React.createElement("span", {
    className: "ph-count"
  }, photos.noAccess.length)), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 10
    }
  }, /*#__PURE__*/React.createElement("label", null, "Describe areas that could not be accessed / cleaned"), /*#__PURE__*/React.createElement("textarea", {
    value: report.noAccessNotes || '',
    onChange: e => onChange && onChange({
      noAccessNotes: e.target.value
    }),
    placeholder: "e.g. Vertical riser behind fixed ceiling \u2014 no access panel fitted. Discharge ductwork above false ceiling in dining area."
  })), /*#__PURE__*/React.createElement(PhotoCapture, {
    photos: Array.isArray(photos.noAccess) ? photos.noAccess : [],
    onChange: arr => onPhotosChange({
      ...photos,
      noAccess: arr
    }),
    label: "No-Access Photos",
    onView: (p, i) => setViewer({
      photos: p,
      index: i
    })
  })), viewer && /*#__PURE__*/React.createElement(PhotoViewer, {
    photos: viewer.photos,
    index: viewer.index,
    onClose: () => setViewer(null)
  }));
}

/* ── Audit scoring step (General Cleaning Audit) ───────────────────────── */
function StepAudit({
  report,
  onChange
}) {
  const setArea = (key, field, val) => {
    const sc = {
      ...report.auditScores,
      [key]: {
        ...report.auditScores?.[key],
        [field]: val
      }
    };
    onChange({
      auditScores: sc
    });
  };
  const res = auditResult(report);
  const resColor = res.pct >= 70 ? 'var(--green)' : res.pct >= 55 ? 'var(--amber)' : res.pct > 0 ? 'var(--red)' : '#94918a';
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: 13,
      color: '#475569',
      marginTop: 0,
      lineHeight: 1.5
    }
  }, "Rate each area. The overall score is calculated automatically and appears on the audit certificate."), AUDIT_AREAS.map(area => {
    const cur = report.auditScores?.[area.key] || {};
    return /*#__PURE__*/React.createElement("div", {
      key: area.key,
      className: "grease-card"
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontWeight: 700,
        fontSize: 13,
        marginBottom: 10,
        color: 'var(--navy)'
      }
    }, area.label), /*#__PURE__*/React.createElement("div", {
      style: {
        display: 'flex',
        gap: 5,
        flexWrap: 'wrap',
        marginBottom: 10
      }
    }, AUDIT_RATINGS.map(r => {
      const active = cur.rating === r;
      const good = r === 'Excellent' || r === 'Good',
        bad = r === 'Poor' || r === 'Fail';
      return /*#__PURE__*/React.createElement("button", {
        key: r,
        className: `pill ${active ? `active ${good ? 'good' : bad ? 'danger' : ''}` : ''}`,
        style: {
          flex: '1 1 30%',
          padding: '9px 4px',
          borderRadius: 8,
          fontSize: 12
        },
        onClick: () => setArea(area.key, 'rating', r)
      }, r);
    })), /*#__PURE__*/React.createElement("input", {
      value: cur.notes || '',
      onChange: e => setArea(area.key, 'notes', e.target.value),
      placeholder: "Notes (optional)\u2026"
    }));
  }), /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginTop: 6,
      textAlign: 'center',
      padding: 18,
      borderColor: resColor
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "stat-lbl"
  }, "Overall Audit Result"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 30,
      fontWeight: 800,
      color: resColor,
      fontFamily: "'JetBrains Mono',monospace"
    }
  }, res.pct, "%"), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 14,
      fontWeight: 700,
      color: resColor
    }
  }, res.label)));
}
function StepSystem({
  report,
  onChange
}) {
  const YesNo = ({
    label,
    field,
    danger
  }) => /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 14,
      fontWeight: 600,
      flex: 1
    }
  }, label), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      gap: 6,
      flexShrink: 0
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: `pill ${report[field] === 'Yes' ? `active ${danger ? 'danger' : 'good'}` : ''}`,
    style: {
      padding: '8px 18px',
      borderRadius: 8,
      fontSize: 13
    },
    onClick: () => onChange({
      [field]: 'Yes'
    })
  }, "Yes"), /*#__PURE__*/React.createElement("button", {
    className: `pill ${report[field] === 'No' ? 'active good' : ''}`,
    style: {
      padding: '8px 18px',
      borderRadius: 8,
      fontSize: 13
    },
    onClick: () => onChange({
      [field]: 'No'
    })
  }, "No")));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "System Dimensions"), /*#__PURE__*/React.createElement("div", {
    className: "row2",
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Total Duct Length (m)"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    type: "number",
    min: "0",
    value: report.systemLength || '',
    onChange: e => onChange({
      systemLength: e.target.value
    }),
    placeholder: "e.g. 12"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Number of Filters"), /*#__PURE__*/React.createElement("input", {
    className: "mono",
    type: "number",
    min: "0",
    value: report.numberOfFilters || '',
    onChange: e => onChange({
      numberOfFilters: e.target.value
    }),
    placeholder: "e.g. 4"
  }))), report.type === 'canopy_clean' && /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Canopy Lights Condition"), /*#__PURE__*/React.createElement("select", {
    value: report.canopyLightsCondition || 'Good',
    onChange: e => onChange({
      canopyLightsCondition: e.target.value
    })
  }, /*#__PURE__*/React.createElement("option", null, "Good"), /*#__PURE__*/React.createElement("option", null, "Fair"), /*#__PURE__*/React.createElement("option", null, "Poor"), /*#__PURE__*/React.createElement("option", null, "N/A"))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Structural Inspection"), /*#__PURE__*/React.createElement(YesNo, {
    label: "Water / Grease Leaks Observed",
    field: "leaks",
    danger: true
  }), /*#__PURE__*/React.createElement(YesNo, {
    label: "Damage to Ductwork / Canopy",
    field: "damage",
    danger: true
  }), /*#__PURE__*/React.createElement(YesNo, {
    label: "Fire Cladding Issues",
    field: "fireCladdingIssues",
    danger: true
  }), /*#__PURE__*/React.createElement(YesNo, {
    label: "Other Defects Noted",
    field: "otherDefects",
    danger: true
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "System Notes"), /*#__PURE__*/React.createElement("textarea", {
    value: report.systemNotes || '',
    onChange: e => onChange({
      systemNotes: e.target.value
    }),
    placeholder: "Any additional structural observations\u2026"
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Access"), /*#__PURE__*/React.createElement(YesNo, {
    label: "Full Safe Access Achieved",
    field: "fullSafeAccess"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Access Comments"), /*#__PURE__*/React.createElement("textarea", {
    value: report.accessComments || '',
    onChange: e => onChange({
      accessComments: e.target.value
    }),
    placeholder: "Describe any access limitations\u2026"
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Equipment & Chemicals"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Equipment Used"), /*#__PURE__*/React.createElement("textarea", {
    value: report.equipmentUsed || '',
    onChange: e => onChange({
      equipmentUsed: e.target.value
    }),
    placeholder: "e.g. Viper AS5160, Rotary Brush System"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", null, "Chemicals Used"), /*#__PURE__*/React.createElement("textarea", {
    value: report.chemicalsUsed || '',
    onChange: e => onChange({
      chemicalsUsed: e.target.value
    }),
    placeholder: "e.g. DG8 Degreaser, Bactericidal Spray"
  })));
}
function StepSummary({
  report,
  onChange
}) {
  const Field = ({
    label,
    field,
    placeholder
  }) => /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 16
    }
  }, /*#__PURE__*/React.createElement("label", null, label), /*#__PURE__*/React.createElement("textarea", {
    value: report[field] || '',
    onChange: e => onChange({
      [field]: e.target.value
    }),
    placeholder: placeholder
  }));
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: 13,
      color: '#475569',
      marginTop: 0,
      lineHeight: 1.5
    }
  }, "These notes appear on the Executive Summary page of the PDF report. Be specific \u2014 these become the formal record of work done."), (report.type === 'ductwork_pcr' || report.type === 'canopy_clean') && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Field, {
    label: "Canopy / Extract Notes",
    field: "canopyNotes",
    placeholder: "Description of canopy clean and condition found\u2026"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Ductwork TR19 Notes",
    field: "ductworkNotes",
    placeholder: "TR19 compliance observations, cleaning method used\u2026"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Structure & Fabric Notes",
    field: "structureNotes",
    placeholder: "Any structural observations or defects\u2026"
  }), report.type === 'ductwork_pcr' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Field, {
    label: "TR19 Access Works",
    field: "tr19AccessWorks",
    placeholder: "Description of access works carried out\u2026"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Vertical Riser Notes",
    field: "verticalRiserNotes",
    placeholder: "Vertical riser observations (if applicable)\u2026"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Roof / Discharge Notes",
    field: "roofAdditionalNotes",
    placeholder: "Roof-mounted fan, discharge termination details\u2026"
  })), report.type === 'kitchen_deep' && /*#__PURE__*/React.createElement(Field, {
    label: "Deep Clean Notes",
    field: "canopyNotes",
    placeholder: "Areas cleaned, method used, products applied\u2026"
  }), report.type === 'kitchen_inspection' && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Field, {
    label: "Inspection Findings",
    field: "inspectionFindings",
    placeholder: "Current condition of the extract system, grease build-up observed, areas of concern\u2026"
  }), /*#__PURE__*/React.createElement(Field, {
    label: "Recommendations",
    field: "recommendations",
    placeholder: "Recommended remedial works, cleaning required, access panels to fit, frequency advised\u2026"
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 16
    }
  }, /*#__PURE__*/React.createElement("label", null, "Next Inspection / Clean Due"), /*#__PURE__*/React.createElement("input", {
    type: "date",
    value: report.nextInspectionDue || '',
    onChange: e => onChange({
      nextInspectionDue: e.target.value
    })
  }))), report.type === 'cleaning_audit' && /*#__PURE__*/React.createElement(Field, {
    label: "Audit Summary & Actions",
    field: "auditSummary",
    placeholder: "Overall findings, areas needing attention, agreed corrective actions\u2026"
  }));
}
function StepSign({
  report,
  photos,
  onChange,
  settings,
  onPDFPreview,
  pdfBusy
}) {
  const photoCount = countPhotos(photos);
  const complete = !!(report.customerName && (report.operatives || []).some(o => o.trim()) && report.engineerName && report.engineerSignature);
  return /*#__PURE__*/React.createElement("div", {
    style: {
      padding: '0 16px 20px'
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "card",
    style: {
      marginBottom: 18,
      padding: 0,
      overflow: 'hidden'
    }
  }, [{
    label: 'Customer',
    value: report.customerName || '—',
    ok: !!report.customerName
  }, {
    label: 'Site',
    value: report.siteName || report.siteAddress || '—',
    ok: !!(report.siteName || report.siteAddress)
  }, {
    label: 'Job ID',
    value: report.jobId || '—',
    ok: true
  }, {
    label: 'Operative(s)',
    value: (report.operatives || []).filter(o => o.trim()).join(', ') || '—',
    ok: (report.operatives || []).some(o => o.trim())
  }, {
    label: 'Date',
    value: formatDate(report.cleanDate || report.createdAt),
    ok: true
  }, {
    label: 'Photos',
    value: `${photoCount} photo${photoCount !== 1 ? 's' : ''}`,
    ok: true
  }].map((row, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '11px 14px',
      borderBottom: '1px solid var(--line-soft)'
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 13,
      color: '#94918a',
      fontWeight: 600
    }
  }, row.label), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("span", {
    style: {
      fontSize: 13,
      fontWeight: 700,
      color: 'var(--ink)',
      maxWidth: 180,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      textAlign: 'right'
    }
  }, row.value), row.ok ? /*#__PURE__*/React.createElement(Icon, {
    name: "check-circle",
    size: 14,
    color: "var(--green)"
  }) : /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 14,
    color: "var(--amber)"
  }))))), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Engineer Sign-Off"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Engineer Name *"), /*#__PURE__*/React.createElement("input", {
    value: report.engineerName || '',
    onChange: e => onChange({
      engineerName: e.target.value
    }),
    placeholder: settings.defaultEngineer || 'Full name'
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement("label", null, "Engineer Signature *"), /*#__PURE__*/React.createElement(SignaturePad, {
    value: report.engineerSignature || '',
    onChange: v => onChange({
      engineerSignature: v
    })
  })), /*#__PURE__*/React.createElement("div", {
    className: "section-title"
  }, "Customer Acknowledgement (optional)"), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 14
    }
  }, /*#__PURE__*/React.createElement("label", null, "Customer Signed Name"), /*#__PURE__*/React.createElement("input", {
    value: report.customerSignedName || '',
    onChange: e => onChange({
      customerSignedName: e.target.value
    }),
    placeholder: "Customer representative name"
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      marginBottom: 18
    }
  }, /*#__PURE__*/React.createElement("label", null, "Customer Signature (optional)"), /*#__PURE__*/React.createElement(SignaturePad, {
    value: report.customerSignature || '',
    onChange: v => onChange({
      customerSignature: v
    })
  })), /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary btn-block",
    onClick: onPDFPreview,
    disabled: pdfBusy,
    style: {
      marginBottom: 10
    }
  }, pdfBusy ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
    className: "loader dark"
  }), "Generating\u2026") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Icon, {
    name: "pdf",
    size: 18
  }), "Preview PDF")), !complete && /*#__PURE__*/React.createElement("div", {
    className: "chip amber",
    style: {
      width: '100%',
      justifyContent: 'center',
      padding: '10px 0',
      borderRadius: 8,
      fontSize: 12,
      marginTop: 4
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "alert",
    size: 13
  }), "Engineer name and signature required to complete"));
}

/* ════════════════════════════════════════════════════════════════════════════
   REPORT WIZARD
   ═════════════════════════════════════════════════════════════════════════ */
function ReportWizard({
  initialReport,
  customers,
  settings,
  onSave,
  onClose
}) {
  const [report, setReport] = useState(initialReport);
  const [photos, setPhotos] = useState({});
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const scrollRef = useRef(null);
  const T = report.type;
  let STEPS;
  if (T === 'ductwork_pcr') STEPS = ['Customer & Site', 'Visit Details', 'Grease Readings', 'Photos', 'System & Access', 'Executive Summary', 'Sign Off'];else if (T === 'kitchen_inspection') STEPS = ['Customer & Site', 'Visit Details', 'Grease Readings', 'Photos', 'System & Access', 'Findings & Recommendations', 'Sign Off'];else if (T === 'cleaning_audit') STEPS = ['Customer & Site', 'Visit Details', 'Audit Scoring', 'Photos', 'Audit Summary', 'Sign Off'];else STEPS = ['Customer & Site', 'Visit Details', 'Photos', 'System & Access', 'Executive Summary', 'Sign Off'];
  const totalSteps = STEPS.length;
  useEffect(() => {
    loadReportPhotos(report.id).then(p => {
      setPhotos(p || {});
      setLoading(false);
    });
  }, [report.id]);
  const showToast = (msg, type = 'success') => {
    setToast({
      msg,
      type
    });
    setTimeout(() => setToast(null), 2400);
  };
  const onChange = patch => {
    setReport(r => ({
      ...r,
      ...patch,
      updatedAt: new Date().toISOString()
    }));
  };
  const scrollTop = () => {
    if (scrollRef.current) scrollRef.current.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };
  const goNext = async () => {
    vibrate(20);
    // Auto-save on every step forward
    const updated = {
      ...report,
      updatedAt: new Date().toISOString()
    };
    await saveReportPhotos(updated.id, photos);
    onSave(updated, false);
    if (step < totalSteps - 1) {
      setStep(s => s + 1);
      scrollTop();
    }
  };
  const goPrev = () => {
    vibrate(15);
    if (step > 0) {
      setStep(s => s - 1);
      scrollTop();
    }
  };
  const handleComplete = async () => {
    const eng = (report.engineerName || '').trim();
    if (!eng) {
      showToast('Engineer name is required', 'error');
      return;
    }
    if (!report.engineerSignature) {
      showToast('Engineer signature is required', 'error');
      return;
    }
    vibrate([30, 20, 60]);
    setLoading(true);
    try {
      const completed = {
        ...report,
        status: 'complete',
        updatedAt: new Date().toISOString(),
        photoCount: countPhotos(photos)
      };
      await saveReportPhotos(completed.id, photos);
      // Optional: auto-upload the finished report + photos to Google Drive
      if (settings.driveAutoUpload && driveConfigured(settings)) {
        try {
          showToast('Uploading to Google Drive…');
          await uploadReportToDrive(completed, photos, settings, m => showToast(m));
          showToast('Saved to Google Drive ✓');
        } catch (e) {
          showToast('Drive upload failed: ' + e.message, 'error');
        }
      }
      onSave(completed, true);
    } finally {
      setLoading(false);
    }
  };
  const handlePDFPreview = async () => {
    setPdfBusy(true);
    try {
      const doc = await generatePDF(report, photos, settings);
      const url = URL.createObjectURL(doc.output('blob'));
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      showToast('PDF error: ' + e.message, 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  // Map step index to component (accounting for no-grease types)
  const getStepComponent = () => {
    const stepNames = STEPS;
    const name = stepNames[step];
    if (name === 'Customer & Site') return /*#__PURE__*/React.createElement(StepCustomer, {
      report: report,
      onChange: onChange,
      customers: customers
    });
    if (name === 'Visit Details') return /*#__PURE__*/React.createElement(StepVisit, {
      report: report,
      onChange: onChange,
      settings: settings
    });
    if (name === 'Grease Readings') return /*#__PURE__*/React.createElement(StepGrease, {
      report: report,
      onChange: onChange
    });
    if (name === 'Audit Scoring') return /*#__PURE__*/React.createElement(StepAudit, {
      report: report,
      onChange: onChange
    });
    if (name === 'Photos') return /*#__PURE__*/React.createElement(StepPhotos, {
      report: report,
      photos: photos,
      onPhotosChange: setPhotos,
      onChange: onChange
    });
    if (name === 'System & Access') return /*#__PURE__*/React.createElement(StepSystem, {
      report: report,
      onChange: onChange
    });
    if (name === 'Executive Summary' || name === 'Findings & Recommendations' || name === 'Audit Summary') return /*#__PURE__*/React.createElement(StepSummary, {
      report: report,
      onChange: onChange
    });
    if (name === 'Sign Off') return /*#__PURE__*/React.createElement(StepSign, {
      report: report,
      photos: photos,
      onChange: onChange,
      settings: settings,
      onPDFPreview: handlePDFPreview,
      pdfBusy: pdfBusy
    });
    return null;
  };
  const isLast = step === totalSteps - 1;
  const t = REPORT_TYPES[report.type];
  return /*#__PURE__*/React.createElement("div", {
    className: "app-shell"
  }, toast && /*#__PURE__*/React.createElement(Toast, {
    message: toast.msg,
    type: toast.type
  }), loading && /*#__PURE__*/React.createElement(LoadingOverlay, {
    text: "Loading report\u2026"
  }), /*#__PURE__*/React.createElement("div", {
    className: "topbar"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onClose
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-left",
    size: 22
  })), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "topbar h1",
    style: {
      fontSize: 16,
      fontWeight: 800
    }
  }, t?.short || 'Report'), /*#__PURE__*/React.createElement("div", {
    className: "sub"
  }, STEPS[step])), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      fontWeight: 700,
      opacity: .7
    }
  }, step + 1, "/", totalSteps)), /*#__PURE__*/React.createElement("div", {
    className: "gold-line"
  }), /*#__PURE__*/React.createElement("div", {
    className: "step-dots"
  }, STEPS.map((_, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: `d ${i === step ? 'active' : i < step ? 'done' : ''}`
  }))), /*#__PURE__*/React.createElement("div", {
    className: "step-header"
  }, /*#__PURE__*/React.createElement("div", {
    className: "step-eyebrow"
  }, t?.short), /*#__PURE__*/React.createElement("h2", {
    className: "step-title"
  }, STEPS[step])), /*#__PURE__*/React.createElement("div", {
    className: "scroll-area",
    ref: scrollRef
  }, getStepComponent()), /*#__PURE__*/React.createElement("div", {
    className: "wizard-nav"
  }, step > 0 ? /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary",
    style: {
      flex: 1
    },
    onClick: goPrev
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-left",
    size: 18
  }), "Back") : /*#__PURE__*/React.createElement("button", {
    className: "btn btn-secondary",
    style: {
      flex: 1
    },
    onClick: onClose
  }, "Cancel"), isLast ? /*#__PURE__*/React.createElement("button", {
    className: "btn btn-gold",
    style: {
      flex: 2
    },
    onClick: handleComplete
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "check-circle",
    size: 18
  }), "Complete Report") : /*#__PURE__*/React.createElement("button", {
    className: "btn btn-primary",
    style: {
      flex: 2
    },
    onClick: goNext
  }, "Next", /*#__PURE__*/React.createElement(Icon, {
    name: "arrow-right",
    size: 18
  }))));
}

/* ════════════════════════════════════════════════════════════════════════════
   MAIN APP
   ═════════════════════════════════════════════════════════════════════════ */
function App() {
  const [tab, setTab] = useState('home');
  const [reports, setReports] = useState(() => load(STORAGE.REPORTS, []));
  const [customers, setCustomers] = useState(() => load(STORAGE.CUSTOMERS, []));
  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...load(STORAGE.SETTINGS, {})
  }));
  const [wizard, setWizard] = useState(null);
  const [newSheet, setNewSheet] = useState(false);
  const [newSheetPrefill, setNewSheetPrefill] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({
      msg,
      type
    });
    setTimeout(() => setToast(null), 2400);
  };
  useEffect(() => {
    const onOn = () => setOnline(true);
    const onOff = () => setOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    // Handle URL shortcuts (manifest shortcuts launch ?new=ductwork_pcr etc.)
    const sp = new URLSearchParams(window.location.search);
    const newType = sp.get('new');
    if (newType && REPORT_TYPES[newType]) {
      startNew(newType);
      window.history.replaceState({}, '', window.location.pathname);
    }
    // Install prompt
    const handler = e => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    // Check install dismissed cooldown
    const dismissed = load(STORAGE.INSTALL_DISMISSED, null);
    if (dismissed && Date.now() - dismissed < 7 * 24 * 60 * 60 * 1000) setInstallPrompt(null);
    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);
  const persistReports = list => {
    setReports(list);
    save(STORAGE.REPORTS, list);
  };
  const persistCustomers = list => {
    setCustomers(list);
    save(STORAGE.CUSTOMERS, list);
  };
  const upsertCustomer = report => {
    if (!report.customerName) return;
    const existing = [...customers];
    const idx = existing.findIndex(c => c.customerName === report.customerName && c.siteName === report.siteName);
    if (idx >= 0) {
      existing[idx] = {
        ...existing[idx],
        lastVisit: report.cleanDate || report.updatedAt,
        visitCount: (existing[idx].visitCount || 1) + 1,
        siteAddress: report.siteAddress || existing[idx].siteAddress,
        sitePostcode: report.sitePostcode || existing[idx].sitePostcode,
        siteTel: report.siteTel || existing[idx].siteTel
      };
    } else {
      existing.push({
        id: `cust_${Date.now()}`,
        customerName: report.customerName,
        siteName: report.siteName || '',
        siteAddress: report.siteAddress || '',
        sitePostcode: report.sitePostcode || '',
        siteTel: report.siteTel || '',
        lastVisit: report.cleanDate || report.updatedAt,
        visitCount: 1
      });
    }
    persistCustomers(existing);
  };
  const startNew = (type, prefill = null) => {
    let r = emptyReport(type);
    if (prefill) {
      r = {
        ...r,
        customerName: prefill.customerName || '',
        siteName: prefill.siteName || '',
        siteAddress: prefill.siteAddress || '',
        sitePostcode: prefill.sitePostcode || '',
        siteTel: prefill.siteTel || ''
      };
    }
    // Auto-fill engineer from settings
    if (settings.defaultEngineer) r.operatives = [settings.defaultEngineer];
    // Auto GPS if enabled
    if (settings.gpsCapture && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        r.gpsLat = pos.coords.latitude.toFixed(5);
        r.gpsLng = pos.coords.longitude.toFixed(5);
      }, () => {}, {
        timeout: 5000
      });
    }
    setWizard(r);
    setNewSheet(false);
    setNewSheetPrefill(null);
  };
  const handleSaveReport = (updated, complete) => {
    const list = [...reports];
    const idx = list.findIndex(r => r.id === updated.id);
    if (idx >= 0) list[idx] = updated;else list.unshift(updated);
    persistReports(list);
    if (complete) {
      upsertCustomer(updated);
      setWizard(null);
      setTab('reports');
      showToast('Report completed ✓');
      vibrate([30, 20, 60]);
    }
  };
  const handleDelete = async id => {
    await deleteReportPhotos(id);
    persistReports(reports.filter(r => r.id !== id));
  };
  const handleClone = r => {
    const cloned = emptyReport(r.type);
    ['customerName', 'siteManagerName', 'siteName', 'siteAddress', 'sitePostcode', 'siteTel', 'operatives', 'coding', 'percentageCleaned', 'cleanFrequency', 'systemLength', 'numberOfFilters', 'equipmentUsed', 'chemicalsUsed'].forEach(k => {
      if (r[k] !== undefined) cloned[k] = r[k];
    });
    setWizard(cloned);
    showToast('Report cloned — now editing copy');
  };
  const handleOpenReport = r => {
    setWizard(r);
    setTab('reports');
  };
  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') setInstallPrompt(null);else save(STORAGE.INSTALL_DISMISSED, Date.now());
  };
  const drafts = reports.filter(r => r.status === 'draft').length;
  if (wizard) {
    return /*#__PURE__*/React.createElement(ReportWizard, {
      key: wizard.id,
      initialReport: wizard,
      customers: customers,
      settings: settings,
      onSave: handleSaveReport,
      onClose: () => setWizard(null)
    });
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "app-shell"
  }, toast && /*#__PURE__*/React.createElement(Toast, {
    message: toast.msg,
    type: toast.type
  }), /*#__PURE__*/React.createElement("div", {
    className: "topbar"
  }, /*#__PURE__*/React.createElement("div", {
    className: "topbar-logo"
  }, "W"), /*#__PURE__*/React.createElement("div", {
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 16,
      fontWeight: 800,
      lineHeight: 1.2
    }
  }, "Wycombe FM"), /*#__PURE__*/React.createElement("div", {
    style: {
      display: 'flex',
      alignItems: 'center',
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 10,
      opacity: .65,
      letterSpacing: '.06em',
      textTransform: 'uppercase'
    }
  }, "Cleaning Reports"), /*#__PURE__*/React.createElement("div", {
    style: {
      width: 6,
      height: 6,
      borderRadius: '50%',
      background: online ? '#4ade80' : '#f87171',
      flexShrink: 0
    }
  }))), tab === 'reports' && /*#__PURE__*/React.createElement("button", {
    onClick: () => setNewSheet(true),
    style: {
      width: 38,
      height: 38,
      borderRadius: 9,
      background: 'var(--gold)',
      color: 'var(--navy)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }
  }, /*#__PURE__*/React.createElement(Icon, {
    name: "plus",
    size: 22
  }))), /*#__PURE__*/React.createElement("div", {
    className: "gold-line"
  }), /*#__PURE__*/React.createElement("div", {
    className: "scroll-area"
  }, tab === 'home' && /*#__PURE__*/React.createElement(Home, {
    reports: reports,
    settings: settings,
    onNewReport: type => type ? startNew(type) : setNewSheet(true),
    onOpenReport: handleOpenReport,
    onInstall: handleInstall,
    installPrompt: installPrompt
  }), tab === 'reports' && /*#__PURE__*/React.createElement(Reports, {
    reports: reports,
    settings: settings,
    onOpenReport: handleOpenReport,
    onDelete: handleDelete,
    onClone: handleClone,
    onNewReport: type => type ? startNew(type) : setNewSheet(true)
  }), tab === 'customers' && /*#__PURE__*/React.createElement(Customers, {
    customers: customers,
    onNewVisit: c => {
      setNewSheetPrefill(c);
      setNewSheet(true);
    }
  }), tab === 'settings' && /*#__PURE__*/React.createElement(Settings, {
    settings: settings,
    onSave: s => {
      setSettings({
        ...DEFAULT_SETTINGS,
        ...s
      });
      save(STORAGE.SETTINGS, s);
      showToast('Settings saved');
    },
    reports: reports,
    customers: customers
  })), /*#__PURE__*/React.createElement("div", {
    className: "tabbar"
  }, [{
    id: 'home',
    icon: 'home',
    label: 'Home'
  }, {
    id: 'reports',
    icon: 'list',
    label: 'Reports'
  }, {
    id: 'customers',
    icon: 'users',
    label: 'Customers'
  }, {
    id: 'settings',
    icon: 'gear',
    label: 'Settings'
  }].map(t => /*#__PURE__*/React.createElement("button", {
    key: t.id,
    className: tab === t.id ? 'active' : '',
    onClick: () => {
      vibrate(10);
      setTab(t.id);
    }
  }, t.id === 'reports' && drafts > 0 && /*#__PURE__*/React.createElement("span", {
    className: "badge"
  }, drafts), /*#__PURE__*/React.createElement(Icon, {
    name: t.icon,
    size: 22
  }), /*#__PURE__*/React.createElement("span", null, t.label)))), newSheet && /*#__PURE__*/React.createElement(NewReportSheet, {
    prefill: newSheetPrefill,
    onPick: type => startNew(type, newSheetPrefill),
    onClose: () => {
      setNewSheet(false);
      setNewSheetPrefill(null);
    }
  }));
}

/* ════════════════════════════════════════════════════════════════════════════
   BOOT
   ═════════════════════════════════════════════════════════════════════════ */
ReactDOM.createRoot(document.getElementById('root')).render( /*#__PURE__*/React.createElement(App, null));