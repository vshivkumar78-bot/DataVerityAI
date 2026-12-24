const menuToggle = document.querySelector('.menu-toggle');
const mainNav = document.querySelector('.main-nav');

menuToggle?.addEventListener('click', () => {
  const isOpen = mainNav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(isOpen));
});

mainNav?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
	mainNav.classList.remove('open');
	menuToggle?.setAttribute('aria-expanded', 'false');
  });
});

document.querySelector('#year').textContent = new Date().getFullYear();

const whatsappToggle = document.querySelector('.whatsapp-toggle');
const whatsappPanel = document.querySelector('#whatsapp-panel');
const whatsappClose = document.querySelector('.whatsapp-close');

const setWhatsAppPanel = (isOpen) => {
  whatsappPanel?.classList.toggle('open', isOpen);
  whatsappPanel?.setAttribute('aria-hidden', String(!isOpen));
  whatsappToggle?.setAttribute('aria-expanded', String(isOpen));
};

whatsappToggle?.addEventListener('click', () => {
  setWhatsAppPanel(!whatsappPanel?.classList.contains('open'));
});

whatsappClose?.addEventListener('click', () => setWhatsAppPanel(false));

const consultationForm = document.querySelector('#consultation-form');
consultationForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(consultationForm);
  const subject = encodeURIComponent('Modernization Assessment Request');
  const body = encodeURIComponent([
    `Work email: ${data.get('email')}`,
    `Company: ${data.get('company')}`,
    `Primary technology need: ${data.get('need')}`
  ].join('\n'));
  window.location.href = `mailto:ssinfotechclass@gmail.com?subject=${subject}&body=${body}`;
});
