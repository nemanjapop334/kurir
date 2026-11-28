(() => {
    const toolbar = document.querySelector('[data-parcel-selection]');
    if (!toolbar) return;
    const all = document.getElementById('parcel-select-all');
    const boxes = Array.from(document.querySelectorAll('.parcel-select'));
    const counter = document.getElementById('parcel-selection-count');
    const remove = document.getElementById('parcel-delete-selected');
    const error = document.getElementById('parcel-selection-error');
    let busy = false;
    const selected = () => boxes.filter(box => box.checked);
    const update = () => {
        const count = selected().length;
        counter.textContent = `Označeno: ${count}`;
        all.checked = boxes.length > 0 && count === boxes.length;
        all.indeterminate = count > 0 && count < boxes.length;
        remove.disabled = busy || count === 0 || count > 500;
        boxes.forEach(box => box.closest('tr').classList.toggle('is-selected', box.checked));
        if (count > 500) {
            error.textContent = 'Možete obrisati najviše 500 pošiljaka odjednom. Smanjite izbor.';
            error.hidden = false;
        } else { error.hidden = true; }
    };
    all.addEventListener('change', () => { boxes.forEach(box => { box.checked = all.checked; }); update(); });
    boxes.forEach(box => box.addEventListener('change', update));
    remove.addEventListener('click', async () => {
        const ids = selected().map(box => box.value);
        if (busy || !ids.length || ids.length > 500) return;
        if (!window.confirm(`Obrisati označene pošiljke (${ids.length})? Ova radnja se ne može poništiti.`)) return;
        busy = true; remove.disabled = true; all.disabled = true;
        boxes.forEach(box => { box.disabled = true; });
        remove.textContent = 'Brisanje…'; error.hidden = true;
        try {
            const response = await fetch('/paket/oznacene', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': toolbar.dataset.csrf },
                body: JSON.stringify({ ids }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.message || 'Brisanje nije uspelo.');
            window.location.reload();
        } catch (failure) {
            error.textContent = failure.message; error.hidden = false;
        } finally {
            busy = false; remove.disabled = false; all.disabled = boxes.length === 0;
            boxes.forEach(box => { box.disabled = false; });
            remove.textContent = 'Obriši označene';
        }
    });
    update();
})();
