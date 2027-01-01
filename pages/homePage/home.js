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
