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


// =====================================================
// RELATÓRIOS PARA IMPRESSÃO
// =====================================================

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const DIAS_SEMANA = [
  'Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'
];

function criarData(texto) {
  const [ano, mes, dia] = texto.split('-').map(Number);
  return new Date(ano, mes - 1, dia);
}

function somarDias(data, quantidade) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + quantidade);
}

function dataBR(data) {
  return data.toLocaleDateString('pt-BR');
}

function escaparHTML(texto) {
  return String(texto).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

// Início, fim, título e período anterior de cada tipo de relatório.
function definirPeriodo(tipo, referencia) {
  const ano = referencia.getFullYear();
  const mes = referencia.getMonth();

  if (tipo === 'semanal') {
    // Semana de segunda a domingo.
    const inicio = somarDias(referencia, -((referencia.getDay() + 6) % 7));
    const fim = somarDias(inicio, 6);

    return {
      titulo: 'Relatório semanal',
      descricao: `${dataBR(inicio)} a ${dataBR(fim)}`,
      inicio,
      fim,
      inicioAnterior: somarDias(inicio, -7)
    };
  }

  if (tipo === 'mensal') {
    return {
      titulo: 'Relatório mensal',
      descricao: `${MESES[mes]} de ${ano}`,
      inicio: new Date(ano, mes, 1),
      fim: new Date(ano, mes + 1, 0),
      inicioAnterior: new Date(ano, mes - 1, 1)
    };
  }

  if (tipo === 'semestral') {
    const primeiroMes = mes < 6 ? 0 : 6;

    return {
      titulo: 'Relatório semestral',
      descricao: `${primeiroMes === 0 ? '1º' : '2º'} semestre de ${ano}`,
      inicio: new Date(ano, primeiroMes, 1),
      fim: new Date(ano, primeiroMes + 6, 0),
      inicioAnterior: new Date(ano, primeiroMes - 6, 1)
    };
  }

  return {
    titulo: 'Relatório anual',
    descricao: `Ano de ${ano}`,
    inicio: new Date(ano, 0, 1),
    fim: new Date(ano, 11, 31),
    inicioAnterior: new Date(ano - 1, 0, 1)
  };
}

// Lista todos os dias do intervalo, inclusive os sem estudo.
function listarDias(inicio, fim, minutosPorData) {
  const dias = [];

  for (let data = inicio; data <= fim; data = somarDias(data, 1)) {
    dias.push({ data, minutos: minutosPorData[formatarDataLocal(data)] || 0 });
  }

  return dias;
}

function resumir(dias) {
  const estudados = dias.filter(d => d.minutos > 0);
  const total = estudados.reduce((soma, d) => soma + d.minutos, 0);

  let maiorSequencia = 0;
  let sequencia = 0;

  dias.forEach(d => {
    sequencia = d.minutos > 0 ? sequencia + 1 : 0;
    maiorSequencia = Math.max(maiorSequencia, sequencia);
  });

  const ordenados = [...estudados].sort((a, b) => b.minutos - a.minutos);

  return {
    total,
    diasCorridos: dias.length,
    diasEstudados: estudados.length,
    frequencia: dias.length ? Math.round(estudados.length / dias.length * 100) : 0,
    mediaPorDia: dias.length ? Math.round(total / dias.length) : 0,
    mediaPorDiaEstudado: estudados.length ? Math.round(total / estudados.length) : 0,
    maiorSequencia,
    melhorDia: ordenados[0],
    menorDia: ordenados[ordenados.length - 1]
  };
}

function agrupar(dias, obterNome) {
  const grupos = new Map();

  dias.forEach(dia => {
    const nome = obterNome(dia.data);

    if (!grupos.has(nome)) grupos.set(nome, []);

    grupos.get(nome).push(dia);
  });

  return [...grupos].map(([nome, lista]) => ({ nome, ...resumir(lista) }));
}

function montarTabela(cabecalho, linhas) {
  return `
    <table>
      <thead><tr>${cabecalho.map(c => `<th>${c}</th>`).join('')}</tr></thead>
      <tbody>
        ${linhas.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>`;
}

function montarTabelaGrupos(primeiraColuna, grupos) {
  const maximo = Math.max(1, ...grupos.map(g => g.total));

  return montarTabela(
    [primeiraColuna, 'Total', 'Dias estudados', 'Média por dia', 'Comparativo'],
    grupos.map(g => [
      g.nome,
      formatarHoras(g.total),
      `${g.diasEstudados} de ${g.diasCorridos}`,
      formatarHoras(g.mediaPorDia),
      `<div class="barra"><div style="width:${g.total / maximo * 100}%"></div></div>`
    ])
  );
}

function montarRelatorio(tipo, referencia, minutosPorData, nomeUsuario) {
  const periodo = definirPeriodo(tipo, referencia);
  const hoje = criarData(formatarDataLocal(new Date()));

  // Dias que ainda não chegaram não entram nas médias.
  const emAndamento = periodo.fim > hoje;
  const fimConsiderado = emAndamento ? hoje : periodo.fim;

  const dias = listarDias(periodo.inicio, fimConsiderado, minutosPorData);
  const resumo = resumir(dias);

  // Compara com o mesmo número de dias do período anterior.
  const fimDoAnterior = somarDias(periodo.inicio, -1);
  let fimComparacao = fimDoAnterior;

  if (emAndamento) {
    const parcial = somarDias(periodo.inicioAnterior, dias.length - 1);
    if (parcial < fimDoAnterior) fimComparacao = parcial;
  }

  const anterior = resumir(
    listarDias(periodo.inicioAnterior, fimComparacao, minutosPorData)
  );

  const diferenca = resumo.total - anterior.total;
  const sinal = diferenca > 0 ? '+' : diferenca < 0 ? '−' : '';
  const percentual = anterior.total
    ? ` (${sinal}${Math.round(Math.abs(diferenca) / anterior.total * 100)}%)`
    : '';

  const descreverDia = d => d
    ? `${dataBR(d.data)} (${DIAS_SEMANA[d.data.getDay()]}): ${formatarHoras(d.minutos)}`
    : 'Nenhum';

  const indicadores = [
    ['Total estudado', formatarHoras(resumo.total)],
    ['Dias estudados', `${resumo.diasEstudados} de ${resumo.diasCorridos}`],
    ['Frequência', `${resumo.frequencia}%`],
    ['Média por dia', formatarHoras(resumo.mediaPorDia)],
    ['Média por dia estudado', formatarHoras(resumo.mediaPorDiaEstudado)],
    ['Maior sequência', `${resumo.maiorSequencia} dia(s)`]
  ];

  let html = `
    <header>
      <h1>Numos · ${periodo.titulo} de estudos</h1>
      <p><strong>${periodo.descricao}</strong></p>
      <p>${escaparHTML(nomeUsuario)} · Gerado em ${dataBR(new Date())}</p>
      ${emAndamento ? `<p class="aviso">Período em andamento: dados até ${dataBR(fimConsiderado)}.</p>` : ''}
    </header>

    <h2>Resumo</h2>
    <div class="indicadores">
      ${indicadores.map(([nome, valor]) =>
        `<div><span>${nome}</span><strong>${valor}</strong></div>`).join('')}
    </div>

    <h2>Destaques</h2>
    ${montarTabela(['Indicador', 'Resultado'], [
      ['Dia com mais estudo', descreverDia(resumo.melhorDia)],
      ['Dia estudado com menos tempo', descreverDia(resumo.menorDia)],
      ['Dias sem estudo', resumo.diasCorridos - resumo.diasEstudados]
    ])}

    <h2>Comparação com o período anterior</h2>
    ${montarTabela(['Período', 'Total', 'Dias estudados'], [
      [`Atual (${dataBR(periodo.inicio)} a ${dataBR(fimConsiderado)})`,
        formatarHoras(resumo.total), resumo.diasEstudados],
      [`Anterior (${dataBR(periodo.inicioAnterior)} a ${dataBR(fimComparacao)})`,
        formatarHoras(anterior.total), anterior.diasEstudados]
    ])}
    <p>Diferença: <strong>${sinal}${formatarHoras(Math.abs(diferenca))}${percentual}</strong></p>`;

  if (tipo === 'mensal') {
    html += '<h2>Semana a semana</h2>' + montarTabelaGrupos('Semana', agrupar(dias, data => {
      const segunda = somarDias(data, -((data.getDay() + 6) % 7));
      return `Semana de ${dataBR(segunda)}`;
    }));
  }

  if (tipo === 'semestral' || tipo === 'anual') {
    html += '<h2>Mês a mês</h2>' +
      montarTabelaGrupos('Mês', agrupar(dias, data => MESES[data.getMonth()]));
  }

  // Segunda a domingo.
  const porDiaSemana = agrupar(dias, data => DIAS_SEMANA[data.getDay()])
    .sort((a, b) =>
      (DIAS_SEMANA.indexOf(a.nome) + 6) % 7 - (DIAS_SEMANA.indexOf(b.nome) + 6) % 7);

  html += '<h2>Desempenho por dia da semana</h2>' +
    montarTabelaGrupos('Dia', porDiaSemana);

  // Semana e mês listam todos os dias; períodos longos, só os dias estudados.
  const longo = tipo === 'semestral' || tipo === 'anual';
  const detalhes = longo ? dias.filter(d => d.minutos > 0) : dias;

  html += `<h2>${longo ? 'Registro dos dias estudados' : 'Registro diário'}</h2>`;

  html += detalhes.length
    ? montarTabela(['Data', 'Dia da semana', 'Tempo estudado'], detalhes.map(d => [
        dataBR(d.data),
        DIAS_SEMANA[d.data.getDay()],
        d.minutos ? formatarHoras(d.minutos) : '—'
      ]))
    : '<p>Nenhum estudo registrado neste período.</p>';

  return html;
}

async function gerarRelatorio(tipo) {
  const user = firebase.auth().currentUser;
  const aviso = document.getElementById('statusRelatorio');
  const valorData = document.getElementById('dataRelatorio').value;

  if (!user) {
    alert('Você precisa estar logado para gerar relatórios.');
    return;
  }

  if (!valorData) {
    alert('Escolha uma data de referência.');
    return;
  }

  if (valorData > formatarDataLocal(new Date())) {
    alert('Escolha uma data até hoje.');
    return;
  }

  aviso.textContent = 'Gerando relatório...';

  try {
    const snapshot = await db.collection('horas')
      .where('user.uid', '==', user.uid)
      .get();

    const minutosPorData = {};

    snapshot.forEach(doc => {
      const dados = doc.data();

      if (typeof dados.date === 'string' && typeof dados.hours === 'number') {
        minutosPorData[dados.date] =
          (minutosPorData[dados.date] || 0) + Math.round(dados.hours * 60);
      }
    });

    document.getElementById('conteudoRelatorio').innerHTML = montarRelatorio(
      tipo,
      criarData(valorData),
      minutosPorData,
      user.displayName || user.email || ''
    );

    const area = document.getElementById('areaRelatorio');
    area.hidden = false;
    document.body.classList.add('com-relatorio');
    area.scrollTop = 0;
    aviso.textContent = '';

  } catch (error) {
    console.error('Erro ao gerar relatório:', error);
    aviso.textContent = 'Não foi possível gerar o relatório. Tente novamente.';
  }
}

document.getElementById('dataRelatorio').value = formatarDataLocal(new Date());
document.getElementById('dataRelatorio').max = formatarDataLocal(new Date());

document.querySelectorAll('[data-periodo]').forEach(botao => {
  botao.addEventListener('click', () => gerarRelatorio(botao.dataset.periodo));
});

document.getElementById('btnImprimir')
  .addEventListener('click', () => window.print());

document.getElementById('btnFecharRelatorio')
  .addEventListener('click', () => {
    document.getElementById('areaRelatorio').hidden = true;
    document.body.classList.remove('com-relatorio');
  });
