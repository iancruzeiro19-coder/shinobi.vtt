export function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const cls = type === 'success'
        ? 'toast-success'
        : (type === 'error' ? 'toast-error' : (type === 'master' ? 'toast-master' : ''));
    toast.className = `toast-item ${cls}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
}

export function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = String(str || '');
    return div.innerHTML;
}