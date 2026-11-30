// Portfolio demo mode for the real Wycombe FM app.
// Gives the app a demo engineer and switches Drive upload off. Everything stays in this browser.
(() => {
  const KEYS = ['wfm_reports_v2', 'wfm_customers_v2', 'wfm_settings_v2', 'wfm_counter_v2', 'wfm_install_dismissed'];
  const settings = {
    companyName: 'Wycombe Facilities Management Ltd', companyShort: 'Wycombe FM',
    companyAddress: 'High Wycombe, Buckinghamshire, UK', companyTel: '07391 559358',
    companyEmail: 'info@wycombefm.co.uk', companyWebsite: 'wycombefm.co.uk',
    defaultEngineer: 'Demo Engineer', haptics: true, gpsCapture: false,
    googleClientId: '', driveAutoUpload: false
  };
  try {
    if (!localStorage.getItem('wfm_settings_v2')) localStorage.setItem('wfm_settings_v2', JSON.stringify(settings));
    localStorage.setItem('wfm_install_dismissed', 'true');
  } catch (e) { /* storage blocked — the app still runs, nothing is kept */ }
  window.demoReset = () => {
    try { KEYS.forEach((k) => localStorage.removeItem(k)); indexedDB.deleteDatabase('wfm_db'); } catch (e) {}
  };
})();
