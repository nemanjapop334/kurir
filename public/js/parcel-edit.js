(() => {
    const modal = document.getElementById('parcel-edit-modal');
    if (!modal) return;
    const form = document.getElementById('parcel-edit-form');
    const error = document.getElementById('parcel-edit-error');
    const save = document.getElementById('parcel-edit-save');
    let trigger, parcelId, version, busy = false;
    const fields = ['adresa', 'telefon', 'grad', 'cena', 'napomena'];
    const close = () => {
        if (busy) return;
        modal.hidden = true;
        document.body.classList.remove('modal-open');
        form.reset();
        if (trigger) trigger.focus();
    };
    document.querySelectorAll('.parcel-edit-button').forEach(button => {
        button.addEventListener('click', () => {
            trigger = button; parcelId = button.dataset.id; version = button.dataset.version;
            fields.forEach(field => { form.elements[field].value = button.dataset[field] || ''; });
            error.hidden = true;
            modal.hidden = false;
            document.body.classList.add('modal-open');
            form.elements.adresa.focus({ preventScroll: true });
        });
    });
    modal.querySelectorAll('[data-close-parcel]').forEach(button => button.addEventListener('click', close));
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    document.addEventListener('keydown', event => {
        if (modal.hidden) return;
        if (event.key === 'Escape') close();
        if (event.key === 'Tab') {
            const controls = Array.from(modal.querySelectorAll('button,input,select,textarea')).filter(control => !control.disabled);
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        busy = true; save.disabled = true; save.textContent = 'Čuvanje…'; error.hidden = true;
        const data = { version };
        fields.forEach(field => { data[field] = form.elements[field].value; });
        try {
            const response = await fetch(`/paket/${parcelId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': modal.dataset.csrf },
                body: JSON.stringify(data),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.message || 'Izmene nisu sačuvane.');
            window.location.reload();
        } catch (failure) {
            error.textContent = failure.message; error.hidden = false;
        } finally { busy = false; save.disabled = false; save.textContent = 'Sačuvaj izmene'; }
    });
})();
