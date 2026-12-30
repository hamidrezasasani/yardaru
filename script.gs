function getPersianDate() {
    const date = new Date();
    const options = { year: 'numeric', month: 'long', day: 'numeric' };
    return new Intl.DateTimeFormat('fa-IR', options).format(date);
}

document.getElementById('jalali-date').innerText = getPersianDate();

let pills = JSON.parse(localStorage.getItem('pills')) || [];

const modal = document.getElementById('modal');
const openModalBtn = document.getElementById('open-modal');
const closeModalBtn = document.getElementById('close-modal');
const savePillBtn = document.getElementById('save-pill');

// مدیریت مودال
openModalBtn.onclick = () => modal.style.display = 'flex';
closeModalBtn.onclick = () => modal.style.display = 'none';

// ذخیره دارو
savePillBtn.onclick = () => {
    const name = document.getElementById('pill-name').value;
    const time = document.getElementById('pill-time').value;
    const imageInput = document.getElementById('pill-image');
    
    if (!name) return alert("لطفاً نام دارو را وارد کنید");

    const reader = new FileReader();
    reader.onload = function(e) {
        const newPill = {
            id: Date.now(),
            name: name,
            time: time,
            image: e.target.result || 'https://via.placeholder.com/60',
            taken: false
        };
        pills.push(newPill);
        saveAndRender();
        modal.style.display = 'none';
        // Reset inputs
        document.getElementById('pill-name').value = '';
    };

    if (imageInput.files[0]) {
        reader.readAsDataURL(imageInput.files[0]);
    } else {
        reader.onload({target: {result: 'https://via.placeholder.com/60'}});
    }
};

function saveAndRender() {
    localStorage.setItem('pills', JSON.stringify(pills));
    renderPills();
}

function renderPills() {
    const lists = {
        morning: document.getElementById('list-morning'),
        noon: document.getElementById('list-noon'),
        evening: document.getElementById('list-evening')
    };

    // پاک کردن لیست‌های قبلی
    Object.values(lists).forEach(list => list.innerHTML = '');

    pills.forEach(pill => {
        const pillDiv = document.createElement('div');
        pillDiv.className = `pill-item ${pill.taken ? 'taken' : ''}`;
        pillDiv.innerHTML = `
            <img src="${pill.image}" alt="${pill.name}">
            <div class="check-mark">✔</div>
            <span>${pill.name}</span>
        `;
        
        pillDiv.onclick = () => togglePill(pill.id);
        
        if (lists[pill.time]) {
            lists[pill.time].appendChild(pillDiv);
        }
    });
}

function togglePill(id) {
    pills = pills.map(p => p.id === id ? {...p, taken: !p.taken} : p);
    saveAndRender();
}

// ثبت Service Worker برای PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js');
    });
}

renderPills();