(() => {
    const panel = document.querySelector('[data-excel-import]');
    if (!panel) return;
    const form = document.getElementById('excel-upload-form');
    const input = document.getElementById('excel-file');
    const status = document.getElementById('excel-status');
    const errors = document.getElementById('excel-errors');
    const preview = document.getElementById('excel-preview');
    const confirm = document.getElementById('excel-confirm');
    let importId = null;
    let busy = false;
    const message = (text, failed = false) => {
        status.hidden = false;
        status.classList.toggle('notice-error', failed);
        status.textContent = text;
    };
    const setBusy = value => {
        busy = value;
        form.querySelector('button').disabled = value;
        confirm.disabled = value;
        input.disabled = value;
    };
    const request = async (url, body) => {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': panel.dataset.csrf },
            body,
        });
        if (response.redirected) throw Error('Sesija je istekla. Osvežite stranicu i prijavite se ponovo.');
        const data = await response.json();
        if (!response.ok) {
            if (data.errors) {
                errors.replaceChildren();
                data.errors.forEach(error => {
                    const item = document.createElement('li');
                    item.textContent = `Red ${error.row}: ${error.message}`;
                    errors.appendChild(item);
                });
                errors.hidden = false;
            }
            throw Error(data.message || 'Zahtev nije uspeo. Pokušajte ponovo.');
        }
        return data;
    };
    input.addEventListener('change', () => {
        importId = null;
        preview.hidden = true;
        errors.hidden = true;
        status.hidden = true;
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        importId = null;
        preview.hidden = true;
        errors.hidden = true;
        const file = input.files[0];
        if (!file || !(/\.xlsx?$/i.test(file.name))) return message('Izaberite Excel fajl sa ekstenzijom .xlsx ili .xls.', true);
        if (file.size > 1024 * 1024) return message('Fajl je prevelik. Maksimum je 1 MB.', true);
        setBusy(true);
        message('Provera fajla je u toku…');
        try {
            const data = await request('/paket/uvoz-excel/pregled', file);
            importId = data.importId;
            const tbody = document.getElementById('excel-preview-rows');
            tbody.replaceChildren();
            data.rows.forEach(row => {
                const tr = document.createElement('tr');
                ['row', 'grad', 'cena', 'adresa', 'telefon', 'napomena'].forEach(field => {
                    const cell = document.createElement('td');
                    cell.textContent = row[field];
                    tr.appendChild(cell);
                });
                tbody.appendChild(tr);
            });
            document.getElementById('excel-count').textContent = String(data.rows.length);
            preview.hidden = false;
            message(`Provereno ${data.rows.length} paketa sa lista „${data.sheetName}“. Potvrdite uvoz.`);
        } catch (error) { message(error.message, true); }
        finally { setBusy(false); }
    });
    confirm.addEventListener('click', async () => {
        if (!importId || busy) return;
        setBusy(true);
        message('Upis paketa je u toku…');
        try {
            const data = await request(`/paket/uvoz-excel/${importId}/potvrdi`);
            message(data.message);
            importId = null;
            preview.hidden = true;
            window.location.assign('/paket');
        } catch (error) { message(error.message, true); }
        finally { setBusy(false); }
    });
})();
