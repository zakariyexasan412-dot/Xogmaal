// USB Mode Config Loader
(function() {
    try {
        fetch('./usb_config.json')
            .then(res => {
                if (res.ok) return res.json();
                return null;
            })
            .then(cfg => {
                if (cfg && cfg.serverUrl) {
                    localStorage.setItem('xogmaal_remote_server', cfg.serverUrl);
                    console.log('✅ USB Mode Active: Connected to remote server:', cfg.serverUrl);
                }
            })
            .catch(() => {});
    } catch(e) {}
})();
