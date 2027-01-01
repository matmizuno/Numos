AOS.init();

const db = firebase.firestore();


// =====================================================
// FUNÇÕES GERAIS
// =====================================================

function logout() {
  firebase.auth().signOut()
    .then(() => {
      window.location.href = '/index.html';
    })
    .catch(error => {
      console.error('Erro ao sair:', error);
    });
}

function formatarDataLocal(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');

  return `${ano}-${mes}-${dia}`;
}


// =====================================================
// AUTENTICAÇÃO
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (user) {
    carregarHorasEstudoHoje(user);
  } else {
    // Para de ouvir o banco quando o usuário sai.
    if (listenerHorasHoje) {
      listenerHorasHoje();
      listenerHorasHoje = null;
    }

    const horasEl = document.getElementById('horasEstudadasHoje');

    if (horasEl) horasEl.textContent = '0h 00min';
  }
});


// =====================================================
// HORAS DE ESTUDO
// =====================================================

let listenerHorasHoje = null;

function formatarHoras(minutosTotais) {
  const horas = Math.floor(minutosTotais / 60);
  const minutos = minutosTotais % 60;

  return `${horas}h ${String(minutos).padStart(2, '0')}min`;
}

function carregarHorasEstudoHoje(user) {
  const hoje = formatarDataLocal(new Date());

  // Um documento por usuário e por dia.
  const documentoId = `${user.uid}_${hoje}`;

  const horasEl = document.getElementById('horasEstudadasHoje');
  const statusEl = document.getElementById('statusHorasEstudo');

  if (listenerHorasHoje) {
    listenerHorasHoje();
    listenerHorasHoje = null;
  }

  listenerHorasHoje = db.collection('horas')
    .doc(documentoId)
    .onSnapshot(snapshot => {
      let totalHoras = 0;

      if (snapshot.exists) {
        const dados = snapshot.data();

        if (dados.user?.uid === user.uid &&
            typeof dados.hours === 'number') {
          totalHoras = dados.hours;
        }
      }

      const minutosTotais = Math.round(totalHoras * 60);

      if (horasEl) {
        horasEl.textContent = formatarHoras(minutosTotais);
      }

      if (statusEl) {
        statusEl.textContent = totalHoras > 0
          ? 'Seu registro de hoje está atualizado.'
          : 'Você ainda não registrou estudos hoje.';
      }

    }, error => {
      console.error('Erro ao carregar horas de estudo:', error);

      if (statusEl) {
        statusEl.textContent = 'Não foi possível carregar seus registros.';
      }
    });
}


// Registrar horas pelo formulário

const formHoras = document.getElementById('formHorasEstudo');

if (formHoras) {
  formHoras.addEventListener('submit', async event => {
    event.preventDefault();

    const user = firebase.auth().currentUser;

    if (!user) {
      alert('Você precisa estar logado para registrar suas horas.');
      return;
    }

    const inputHoras = document.getElementById('inputHoras');
    const inputMinutos = document.getElementById('inputMinutos');
    const botao = document.getElementById('btnRegistrarEstudo');
    const statusEl = document.getElementById('statusHorasEstudo');

    const horas = Number(inputHoras.value);
    const minutos = Number(inputMinutos.value);

    if (
      !Number.isInteger(horas) ||
      !Number.isInteger(minutos) ||
      horas < 0 ||
      minutos < 0 ||
      minutos > 59 ||
      (horas === 0 && minutos === 0)
    ) {
      alert('Informe uma quantidade válida de horas e minutos.');
      return;
    }

    const minutosAdicionados = (horas * 60) + minutos;
    const horasAdicionadas = minutosAdicionados / 60;

    const hoje = formatarDataLocal(new Date());
    const documentoId = `${user.uid}_${hoje}`;

    const referencia = db.collection('horas').doc(documentoId);

    botao.disabled = true;
    botao.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Salvando...';

    try {
      await db.runTransaction(async transaction => {
        const documento = await transaction.get(referencia);

        let totalAnterior = 0;

        if (documento.exists) {
          const dados = documento.data();

          if (dados.user?.uid !== user.uid) {
            throw new Error('Não foi possível validar o proprietário do registro.');
          }

          if (typeof dados.hours === 'number') {
            totalAnterior = dados.hours;
          }
        }

        const novoTotal = Number(
          (totalAnterior + horasAdicionadas).toFixed(6)
        );

        transaction.set(referencia, {
          date: hoje,
          hours: novoTotal,
          user: {
            uid: user.uid
          }
        });
      });

      inputHoras.value = '0';
      inputMinutos.value = '0';

      if (statusEl) {
        statusEl.textContent = 'Horas registradas com sucesso!';
      }

    } catch (error) {
      console.error('Erro ao registrar horas:', error);
      alert('Não foi possível registrar suas horas. Tente novamente.');
    } finally {
      botao.disabled = false;
      botao.innerHTML = '<i class="fa-solid fa-plus"></i> Registrar horas';
    }
  });
}
