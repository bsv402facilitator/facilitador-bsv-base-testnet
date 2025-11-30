/**
 * Cliente X402 BSV Testnet Demo
 * Versión simplificada sin dependencias externas para testing
 * v1.0.4 - Using sourceTransaction instead of sourceSatoshis
 */

// Estado global de la aplicación
const state = {
  privateKey: null,
  address: null,
  utxos: [],
  paymentRequirements: null
};

// Elementos del DOM
const elements = {
  walletAddress: document.getElementById('walletAddress'),
  walletBalance: document.getElementById('walletBalance'),
  refreshBalance: document.getElementById('refreshBalance'),
  newWallet: document.getElementById('newWallet'),
  resourceServerUrl: document.getElementById('resourceServerUrl'),
  resourceEndpoint: document.getElementById('resourceEndpoint'),
  requestResource: document.getElementById('requestResource'),
  paymentSection: document.getElementById('paymentSection'),
  paymentNetwork: document.getElementById('paymentNetwork'),
  paymentAmount: document.getElementById('paymentAmount'),
  paymentAddress: document.getElementById('paymentAddress'),
  paymentResource: document.getElementById('paymentResource'),
  paymentTimeout: document.getElementById('paymentTimeout'),
  paymentDescription: document.getElementById('paymentDescription'),
  paymentDescriptionRow: document.getElementById('paymentDescriptionRow'),
  createPayment: document.getElementById('createPayment'),
  status: document.getElementById('status')
};

// Flag para indicar si el SDK está cargado
let bsvSDKLoaded = false;
let BSV = null;

/**
 * Cargar el SDK de BSV de forma dinámica
 */
async function loadBSVSDK() {
  try {
    showStatus('Cargando SDK de BSV...', 'info');

    // Intentar cargar desde CDN con método más compatible
    const script = document.createElement('script');
    script.type = 'module';
    script.textContent = `
      import * as bsvModule from 'https://esm.sh/@bsv/sdk@1.7.0';
      window.bsvSDK = bsvModule;
      window.dispatchEvent(new Event('bsvSDKLoaded'));
    `;
    document.head.appendChild(script);

    // Esperar a que se cargue
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout')), 10000);
      window.addEventListener('bsvSDKLoaded', () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
    });

    BSV = window.bsvSDK;
    bsvSDKLoaded = true;

    showStatus('SDK de BSV cargado correctamente', 'success');
    return true;
  } catch (error) {
    console.error('Error loading BSV SDK:', error);
    showStatus('⚠️ SDK de BSV no disponible. Puedes ver el flujo 402 pero no crear transacciones reales. Usa direcciones de ejemplo para testing.', 'error');

    // Modo fallback - generar wallet de prueba
    bsvSDKLoaded = false;
    return false;
  }
}

/**
 * Generar dirección de prueba (fallback si el SDK no carga)
 * Usar direcciones testnet BSV válidas conocidas para testing
 */
function generateTestAddress() {
  // Direcciones testnet BSV válidas de ejemplo para testing
  const testAddresses = [
    'n2UbHKLz7BRkC3cF9WZYoH5k4NR7DqPGmh',
    'mhMvhLEPsPCTB5Y8ZZLwUk7H7wQ6qQ6mCh',
    'n1KHaLPvdM3QEyoZFYsn2RvhggMGmLsMhd',
    'mpXwg4jMtRhuSpVq4xS3HFHmCmWp9NyGKt'
  ];

  // Seleccionar una aleatoria
  return testAddresses[Math.floor(Math.random() * testAddresses.length)];
}

/**
 * Inicialización de la wallet
 */
async function initWallet() {
  showStatus('Inicializando wallet...', 'info');

  // Intentar cargar SDK
  const sdkLoaded = await loadBSVSDK();

  if (sdkLoaded && BSV) {
    // Usar SDK real
    const savedKey = localStorage.getItem('bsv_testnet_key');

    if (savedKey) {
      try {
        state.privateKey = BSV.PrivateKey.fromWif(savedKey);
      } catch (e) {
        console.error('Error loading saved key:', e);
        state.privateKey = BSV.PrivateKey.fromRandom();
        localStorage.setItem('bsv_testnet_key', state.privateKey.toWif());
      }
    } else {
      state.privateKey = BSV.PrivateKey.fromRandom();
      localStorage.setItem('bsv_testnet_key', state.privateKey.toWif());
    }

    const publicKey = state.privateKey.toPublicKey();
    state.address = publicKey.toAddress('testnet').toString();
  } else {
    // Modo fallback - usar direcciones de prueba
    const savedAddr = localStorage.getItem('bsv_testnet_addr');

    if (savedAddr) {
      state.address = savedAddr;
    } else {
      state.address = generateTestAddress();
      localStorage.setItem('bsv_testnet_addr', state.address);
    }
  }

  elements.walletAddress.value = state.address;
  showStatus(`Wallet inicializada: ${state.address}`, 'success');
}

/**
 * Crear nueva wallet
 */
async function createNewWallet() {
  if (!confirm('¿Estás seguro? Esto eliminará tu wallet actual y generará una nueva.')) {
    return;
  }

  if (bsvSDKLoaded && BSV) {
    state.privateKey = BSV.PrivateKey.fromRandom();
    localStorage.setItem('bsv_testnet_key', state.privateKey.toWif());

    const publicKey = state.privateKey.toPublicKey();
    state.address = publicKey.toAddress('testnet').toString();
  } else {
    state.address = generateTestAddress();
    localStorage.setItem('bsv_testnet_addr', state.address);
  }

  elements.walletAddress.value = state.address;
  elements.walletBalance.value = '0';
  state.utxos = [];

  showStatus('Nueva wallet generada. Necesitarás fondos de un faucet testnet.', 'info');
}

/**
 * Actualizar balance consultando UTXOs
 */
async function refreshBalance() {
  setLoading(elements.refreshBalance, true);
  showStatus('Consultando balance...', 'info');

  try {
    const response = await fetch(
      `https://api.whatsonchain.com/v1/bsv/test/address/${state.address}/unspent`
    );

    if (!response.ok) {
      if (response.status === 404) {
        state.utxos = [];
        elements.walletBalance.value = '0';
        showStatus('Sin fondos. Obtén BSV testnet de un faucet: https://faucet.bitcoincloud.net/', 'info');
        return;
      }
      throw new Error(`Error HTTP: ${response.status}`);
    }

    const utxos = await response.json();
    state.utxos = utxos;

    const balance = utxos.reduce((sum, utxo) => sum + utxo.value, 0);
    elements.walletBalance.value = balance.toString();

    showStatus(`Balance actualizado: ${balance} satoshis (${utxos.length} UTXOs)`, 'success');
  } catch (error) {
    console.error('Error refreshing balance:', error);
    showStatus(`Error al consultar balance: ${error.message}`, 'error');
  } finally {
    setLoading(elements.refreshBalance, false);
  }
}

/**
 * Solicitar recurso protegido (recibe 402)
 */
async function requestProtectedResource() {
  setLoading(elements.requestResource, true);
  showStatus('Solicitando recurso protegido...', 'info');

  const url = elements.resourceServerUrl.value + elements.resourceEndpoint.value;

  try {
    const response = await fetch(url);

    if (response.status === 402) {
      const paymentReqs = await response.json();
      state.paymentRequirements = paymentReqs;

      displayPaymentRequirements(paymentReqs);
      elements.paymentSection.classList.remove('hidden');
      showStatus('402 Payment Required - Revisa los requisitos de pago', 'info');
    } else if (response.status === 200) {
      const data = await response.json();
      showStatus(`Recurso obtenido: ${JSON.stringify(data)}`, 'success');
    } else {
      throw new Error(`Respuesta inesperada: ${response.status}`);
    }
  } catch (error) {
    console.error('Error requesting resource:', error);
    showStatus(`Error al solicitar recurso: ${error.message}`, 'error');
  } finally {
    setLoading(elements.requestResource, false);
  }
}

/**
 * Mostrar PaymentRequirements en la UI
 */
function displayPaymentRequirements(reqs) {
  elements.paymentNetwork.textContent = reqs.network || '-';
  elements.paymentAmount.textContent = `${reqs.maxAmountRequired} satoshis`;
  elements.paymentAddress.textContent = reqs.payTo || '-';
  elements.paymentResource.textContent = reqs.resource || '-';
  elements.paymentTimeout.textContent = `${reqs.maxTimeoutSeconds} segundos`;

  if (reqs.description) {
    elements.paymentDescription.textContent = reqs.description;
    elements.paymentDescriptionRow.classList.remove('hidden');
  } else {
    elements.paymentDescriptionRow.classList.add('hidden');
  }
}

/**
 * Crear y enviar pago BSV
 */
async function createAndSendPayment() {
  if (!state.paymentRequirements) {
    showStatus('Error: No hay requisitos de pago cargados', 'error');
    return;
  }

  if (!bsvSDKLoaded) {
    showStatus('Error: El SDK de BSV no está disponible. No se pueden crear transacciones reales.', 'error');
    return;
  }

  setLoading(elements.createPayment, true);
  showStatus('Creando transacción BSV...', 'info');

  try {
    if (state.utxos.length === 0) {
      throw new Error('No tienes fondos. Refresca el balance primero.');
    }

    const amountRequired = parseInt(state.paymentRequirements.maxAmountRequired);
    const payToAddress = state.paymentRequirements.payTo;
    const totalBalance = state.utxos.reduce((sum, utxo) => sum + utxo.value, 0);
    const estimatedFee = 500;

    if (totalBalance < amountRequired + estimatedFee) {
      throw new Error(`Fondos insuficientes. Necesitas al menos ${amountRequired + estimatedFee} satoshis.`);
    }

    // Obtener transacciones fuente de cada UTXO
    showStatus('Obteniendo transacciones fuente...', 'info');
    for (const utxo of state.utxos) {
      const txResponse = await fetch(
        `https://api.whatsonchain.com/v1/bsv/test/tx/${utxo.tx_hash}/hex`
      );
      const txHex = await txResponse.text();
      utxo.sourceTransaction = BSV.Transaction.fromHex(txHex);
    }

    // Crear transacción
    showStatus('Creando transacción BSV...', 'info');
    const tx = new BSV.Transaction();

    // Agregar inputs
    for (const utxo of state.utxos) {
      tx.addInput({
        sourceTransaction: utxo.sourceTransaction,
        sourceOutputIndex: utxo.tx_pos,
        unlockingScriptTemplate: new BSV.P2PKH().unlock(state.privateKey),
        sequence: 0xffffffff
      });
    }

    // Output para el merchant
    tx.addOutput({
      lockingScript: new BSV.P2PKH().lock(payToAddress),
      satoshis: amountRequired
    });

    // Output de cambio
    const change = totalBalance - amountRequired - estimatedFee;
    if (change > 0) {
      tx.addOutput({
        lockingScript: new BSV.P2PKH().lock(state.address),
        satoshis: change
      });
    }

    // Firmar
    await tx.sign();

    // Serializar a hex
    const txHex = tx.toHex();

    // Convertir a base64
    const txBase64 = btoa(
      txHex.match(/\w{2}/g).map(byte => String.fromCharCode(parseInt(byte, 16))).join('')
    );

    showStatus('Transacción creada. Enviando pago...', 'info');

    // Crear PaymentPayload
    const paymentPayload = {
      x402Version: 1,
      scheme: 'exact',
      network: 'bsv-testnet',
      payload: {
        transaction: txBase64
      }
    };

    const paymentPayloadBase64 = btoa(JSON.stringify(paymentPayload));

    // Hacer request con X-PAYMENT
    const url = elements.resourceServerUrl.value + elements.resourceEndpoint.value;
    const response = await fetch(url, {
      headers: {
        'X-PAYMENT': paymentPayloadBase64
      }
    });

    if (response.status === 200) {
      const data = await response.json();

      let message = '¡Pago exitoso!';
      if (data.txid) {
        message += `\n\nTXID: ${data.txid}`;
        message += `\n\nVer en blockchain: https://test.whatsonchain.com/tx/${data.txid}`;
      }
      if (data.data) {
        message += `\n\nDatos recibidos: ${JSON.stringify(data.data)}`;
      }

      showStatus(message, 'success');

      state.paymentRequirements = null;
      elements.paymentSection.classList.add('hidden');

      setTimeout(refreshBalance, 3000);
    } else if (response.status === 402) {
      const error = await response.json();
      showStatus(`Pago rechazado: ${error.error || error.invalidReason || 'Razón desconocida'}`, 'error');
    } else {
      throw new Error(`Respuesta inesperada: ${response.status}`);
    }
  } catch (error) {
    console.error('Error creating payment:', error);
    showStatus(`Error: ${error.message}`, 'error');
  } finally {
    setLoading(elements.createPayment, false);
  }
}

/**
 * Mostrar mensaje de estado
 */
function showStatus(message, type = 'info') {
  elements.status.textContent = message;
  elements.status.className = `status ${type} show`;
}

/**
 * Establecer estado de carga
 */
function setLoading(button, isLoading) {
  if (isLoading) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.innerHTML = '<span class="loading"></span>Procesando...';
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText || button.textContent.replace('Procesando...', '');
  }
}

// Event listeners
elements.newWallet.addEventListener('click', createNewWallet);
elements.refreshBalance.addEventListener('click', refreshBalance);
elements.requestResource.addEventListener('click', requestProtectedResource);
elements.createPayment.addEventListener('click', createAndSendPayment);

// Inicialización
document.addEventListener('DOMContentLoaded', async () => {
  await initWallet();
});
