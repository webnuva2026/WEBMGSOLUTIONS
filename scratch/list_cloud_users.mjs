const BASE_URL_CLOUD = 'https://webmgsolutions.onrender.com';

async function listUsers() {
  const loginRes = await fetch(`${BASE_URL_CLOUD}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@mgsolutions.pe', password: 'CambiarEsto2026!' })
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Fallo login en Render: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;

  const usersRes = await fetch(`${BASE_URL_CLOUD}/api/usuarios`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const usersData = await usersRes.json();
  console.log('Usuarios en Render Cloud:', JSON.stringify(usersData.usuarios, null, 2));
}

listUsers().catch(console.error);

