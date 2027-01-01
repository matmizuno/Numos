AOS.init();

const db = firebase.firestore();

const nomeMeses = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

document.getElementById('mesAtual').textContent =
  nomeMeses[new Date().getMonth()];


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

function formateDate(dateString) {
  const [year, month, day] = ('' + dateString).split('-').map(Number);

  if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
    const date = new Date(year, month - 1, day);

    return date.toLocaleDateString('pt-BR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  const d = new Date(dateString);

  return isNaN(d.getTime())
    ? dateString
    : d.toLocaleDateString('pt-BR');
}

function converterData(data) {
  if (data && typeof data.toDate === 'function') {
    return data.toDate();
  }

  if (typeof data === 'string' && data.includes('-')) {
    const partes = data.split('-').map(Number);
    return new Date(partes[0], partes[1] - 1, partes[2]);
  }

  return new Date(data);
}


// =====================================================
// AUTENTICAÇÃO E ALERTAS
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (user) {
    verificarAlerta(user);
    findRecentTransactions(user);
    carregarHorasEstudoHoje(user);
  } else {
    const horasEl = document.getElementById('horasEstudadasHoje');

    if (horasEl) horasEl.textContent = '0h 00min';
  }
});

function verificarAlerta(user) {
  const alertaEl = document.getElementById('alertaBoasVindas');

  if (!alertaEl) return;

  db.collection('alerts').doc(user.uid).get()
    .then(doc => {
      const data = doc.data();

      alertaEl.style.display =
        (!data || data.alertaLogin !== 'nao') ? 'block' : 'none';
    })
    .catch(error => {
      console.error('Erro ao verificar alerta:', error);
    });
}


// =====================================================
// TRANSAÇÕES
// =====================================================

function findRecentTransactions(user) {
  db.collection('transactions')
    .where('user.uid', '==', user.uid)
    .orderBy('date', 'desc')
    .get()
    .then(snapshot => {
      const transactions = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      }));

      addTransaction(transactions);
    })
    .catch(error => {
      console.error('Erro ao buscar transações:', error);
    });
}

function addTransaction(transactions) {
  const transactionsList = document.getElementById('transactions');

  if (!transactionsList) return;

  transactionsList.innerHTML = '';

  transactions.forEach(transaction => {
    const divDespesa = document.createElement('div');
    divDespesa.className = 'despesa';

    const liTipo = document.createElement('li');
    liTipo.className = 'transaction-item tipo';
    liTipo.textContent = transaction.transactiontype;

    const liData = document.createElement('li');
    liData.className = 'transaction-item data';
    liData.textContent = formateDate(transaction.date);

    const liValor = document.createElement('li');
    liValor.className = 'transaction-item valor';

    liValor.textContent =
      `${transaction.money.currency} ${transaction.money.value.toFixed(2)}`;

    const btnExcluir = document.createElement('button');
    btnExcluir.textContent = 'Excluir';
    btnExcluir.className = 'btn-excluir';
    btnExcluir.onclick = () => deleteTransaction(transaction.id);

    divDespesa.appendChild(liTipo);
    divDespesa.appendChild(liData);
    divDespesa.appendChild(liValor);
    divDespesa.appendChild(btnExcluir);

    transactionsList.appendChild(divDespesa);
  });
}

function deleteTransaction(transactionId) {
  const user = firebase.auth().currentUser;

  if (!user) {
    alert('Você precisa estar logado para excluir a despesa.');
    return;
  }

  db.collection('transactions').doc(transactionId).delete()
    .then(() => {
      console.log('Despesa excluída com sucesso!');
      findRecentTransactions(user);
    })
    .catch(error => {
      console.error('Erro ao excluir despesa:', error);
    });
}


// =====================================================
// HORAS DE ESTUDO - HOME PAGE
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


// Registrar horas pelo formulário da Home Page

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


// =====================================================
// RECEITAS E DESPESAS ATUAIS
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (user) {

    db.collection('receita')
      .where('user.uid', '==', user.uid)
      .onSnapshot(snapshot => {
        let totalReceita = 0;

        snapshot.forEach(doc => {
          const data = doc.data();

          if (data.receita &&
              typeof data.receita.valorReceita === 'number') {
            totalReceita += data.receita.valorReceita;
          }
        });

        document.getElementById('valorReceita').textContent =
          `R$ ${totalReceita.toFixed(2).replace('.', ',')}`;
      }, error => {
        console.error('Erro ao carregar receitas:', error);
      });


    db.collection('transactions')
      .where('user.uid', '==', user.uid)
      .where('type', '==', 'expense')
      .onSnapshot(snapshot => {
        let totalDespesa = 0;

        const mesAtual = new Date().getMonth();
        const anoAtual = new Date().getFullYear();

        snapshot.forEach(doc => {
          const data = doc.data();

          if (data.money && typeof data.money.value === 'number') {
            const dataDespesa = converterData(data.date);

            if (
              !isNaN(dataDespesa.getTime()) &&
              dataDespesa.getMonth() === mesAtual &&
              dataDespesa.getFullYear() === anoAtual
            ) {
              totalDespesa += data.money.value;
            }
          }
        });

        document.getElementById('valorDespesa').textContent =
          `R$ ${totalDespesa.toFixed(2).replace('.', ',')}`;
      }, error => {
        console.error('Erro ao carregar despesas:', error);
      });

  } else {
    document.getElementById('valorReceita').textContent = 'R$ 0,00';
    document.getElementById('valorDespesa').textContent = 'R$ 0,00';
  }
});


// =====================================================
// RELATÓRIO MENSAL FINANCEIRO
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (!user) return;

  const mesAtual = new Date().getMonth();
  const anoAtual = new Date().getFullYear();

  let totalReceitaMes = 0;
  let totalDespesaMes = 0;

  db.collection('receita')
    .where('user.uid', '==', user.uid)
    .get()
    .then(snapshot => {
      snapshot.forEach(doc => {
        const data = doc.data();

        if (typeof data.receita?.valorReceita === 'number') {
          totalReceitaMes += data.receita.valorReceita;
        }
      });

      return db.collection('transactions')
        .where('user.uid', '==', user.uid)
        .where('type', '==', 'expense')
        .get();
    })
    .then(snapshot => {
      snapshot.forEach(doc => {
        const data = doc.data();

        if (typeof data.money?.value === 'number') {
          const dataDespesa = converterData(data.date);

          if (
            !isNaN(dataDespesa.getTime()) &&
            dataDespesa.getMonth() === mesAtual &&
            dataDespesa.getFullYear() === anoAtual
          ) {
            totalDespesaMes += data.money.value;
          }
        }
      });

      totalReceitaMes = Math.max(0, totalReceitaMes);

      if (totalDespesaMes > totalReceitaMes) {
        totalDespesaMes = totalReceitaMes;
      }

      const saldoAtual = totalReceitaMes - totalDespesaMes;
      const saldoFinal = Math.max(0, saldoAtual);

      document.getElementById('totalDespesasMesAtual').textContent =
        `R$ ${saldoFinal.toFixed(2).replace('.', ',')}`;

      document.getElementById('valorMensal').textContent =
        `R$ ${totalDespesaMes.toFixed(2).replace('.', ',')}`;

      const restante = totalReceitaMes - totalDespesaMes;

      if (window.graficoRoscaChart) {
        window.graficoRoscaChart.destroy();
      }

      const canvas = document.getElementById('graficoRosca');

      if (!canvas) return;

      const ctx = canvas.getContext('2d');

      window.graficoRoscaChart = new Chart(ctx, {
        type: 'doughnut',

        data: {
          labels: ['Despesas', 'Restante da Receita'],

          datasets: [{
            data: [totalDespesaMes, restante],
            backgroundColor: ['#4B9CD3', '#A7C7E7'],
            borderWidth: 1
          }]
        },

        options: {
          responsive: true,

          plugins: {
            legend: {
              position: 'bottom'
            }
          }
        }
      });
    })
    .catch(error => {
      console.error('Erro ao gerar gráfico mensal:', error);
    });
});


// =====================================================
// RELATÓRIO DO MÊS PASSADO
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (!user) return;

  const hoje = new Date();

  let mesPassado = hoje.getMonth() - 1;
  let anoMesPassado = hoje.getFullYear();

  if (mesPassado < 0) {
    mesPassado = 11;
    anoMesPassado -= 1;
  }

  let totalDespesaPassado = 0;

  db.collection('transactions')
    .where('user.uid', '==', user.uid)
    .where('type', '==', 'expense')
    .get()
    .then(snapshot => {
      snapshot.forEach(doc => {
        const data = doc.data();
        const dataDespesa = converterData(data.date);

        if (
          !isNaN(dataDespesa.getTime()) &&
          dataDespesa.getMonth() === mesPassado &&
          dataDespesa.getFullYear() === anoMesPassado &&
          typeof data.money?.value === 'number'
        ) {
          totalDespesaPassado += data.money.value;
        }
      });

      document.getElementById('despesaMesPassado').textContent =
        `R$ ${totalDespesaPassado.toFixed(2).replace('.', ',')}`;

      document.getElementById('mesPassado').textContent =
        nomeMeses[mesPassado];

      if (window.graficoRoscaMesPassadoChart) {
        window.graficoRoscaMesPassadoChart.destroy();
      }

      const canvasEl = document.getElementById('graficoRoscaMesPassado');

      if (!canvasEl) return;

      const ctx = canvasEl.getContext('2d');

      window.graficoRoscaMesPassadoChart = new Chart(ctx, {
        type: 'doughnut',

        data: {
          labels: ['Despesas'],

          datasets: [{
            data: [totalDespesaPassado],
            backgroundColor: ['#3B82F6'],
            borderWidth: 1
          }]
        },

        options: {
          responsive: true,

          plugins: {
            legend: {
              position: 'bottom'
            }
          }
        }
      });
    })
    .catch(error => {
      console.error('Erro ao gerar gráfico do mês passado:', error);
    });
});


// =====================================================
// GRÁFICO SEMESTRAL FINANCEIRO
// =====================================================

firebase.auth().onAuthStateChanged(user => {
  if (!user) return;

  const hoje = new Date();

  const nomeMesesAbrev = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
  ];

  const mesesUltimos6 = [];

  for (let i = 0; i < 6; i++) {
    const d = new Date(
      hoje.getFullYear(),
      hoje.getMonth() - i,
      1
    );

    mesesUltimos6.push({
      mes: d.getMonth(),
      ano: d.getFullYear()
    });
  }

  const totaisPorMes = {};

  mesesUltimos6.forEach(({ mes, ano }) => {
    totaisPorMes[`${ano}-${mes}`] = 0;
  });

  db.collection('transactions')
    .where('user.uid', '==', user.uid)
    .where('type', '==', 'expense')
    .get()
    .then(snapshot => {

      snapshot.forEach(doc => {
        const data = doc.data();
        const dataDespesa = converterData(data.date);

        if (!isNaN(dataDespesa.getTime())) {
          const mes = dataDespesa.getMonth();
          const ano = dataDespesa.getFullYear();

          const chave = `${ano}-${mes}`;

          if (
            Object.prototype.hasOwnProperty.call(totaisPorMes, chave) &&
            typeof data.money?.value === 'number'
          ) {
            totaisPorMes[chave] += data.money.value;
          }
        }
      });

      const labels = [];
      const valores = [];

      for (let i = mesesUltimos6.length - 1; i >= 0; i--) {
        const { mes, ano } = mesesUltimos6[i];

        labels.push(`${nomeMesesAbrev[mes]}/${ano}`);
        valores.push(totaisPorMes[`${ano}-${mes}`]);
      }

      const canvas = document.getElementById('graficoSemestralCanvas');

      if (!canvas) return;

      const ctx = canvas.getContext('2d');

      if (window.graficoSemestralChart) {
        window.graficoSemestralChart.destroy();
      }

      window.graficoSemestralChart = new Chart(ctx, {
        type: 'bar',

        data: {
          labels,

          datasets: [{
            label: 'Despesas (R$)',
            data: valores,
            backgroundColor: '#4B9CD3'
          }]
        },

        options: {
          responsive: true,

          scales: {
            y: {
              beginAtZero: true,

              ticks: {
                callback: function(value) {
                  return 'R$ ' + Number(value).toFixed(2).replace('.', ',');
                }
              }
            }
          },

          plugins: {
            legend: {
              display: false
            }
          }
        }
      });
    })
    .catch(error => {
      console.error('Erro ao gerar gráfico semestral:', error);
    });
});
