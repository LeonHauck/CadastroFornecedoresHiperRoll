document.addEventListener('DOMContentLoaded', () => {
    const cnpjInput = document.getElementById('cnpj');
    const cepInput = document.getElementById('cep');
    const supplierForm = document.getElementById('supplierForm');
    const isencaoSelect = document.getElementById('isencaoFiscal');
    const nextBtn = document.getElementById('nextBtn');
    const prevBtn = document.getElementById('prevBtn');
    const submitBtn = document.getElementById('submitBtn');
    const totalSteps = 4;

    let currentStep = 1;
    let validatedCnpj = '';   // CNPJ/CPF já confirmado (pela API ou manualmente pelo usuário)
    let cnpjAttempts = {};
    let lastSubmittedData = {}; // To keep data for PDF after form reset

    const cleanDoc = (v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const isDocValidated = () => validatedCnpj !== '' && validatedCnpj === cleanDoc(cnpjInput.value);

    // --- NAVIGATION LOGIC ---
    function showStep(step) {
        document.querySelectorAll('.form-section').forEach(s => s.classList.remove('active'));
        document.getElementById(`section${step}`).classList.add('active');

        const progress = ((step - 1) / (totalSteps - 1)) * 100;
        document.getElementById('progressBar').style.width = `${progress}%`;

        document.querySelectorAll('.step-indicator').forEach((ind, index) => {
            if (index + 1 === step) {
                ind.classList.add('active');
                ind.classList.remove('completed');
                ind.innerHTML = index + 1;
            } else if (index + 1 < step) {
                ind.classList.remove('active');
                ind.classList.add('completed');
                ind.innerHTML = '✓';
            } else {
                ind.classList.remove('active', 'completed');
                ind.innerHTML = index + 1;
            }
        });

        prevBtn.style.display = step === 1 ? 'none' : 'block';
        if (step === totalSteps) {
            nextBtn.style.display = 'none';
            submitBtn.style.display = 'flex';
        } else {
            nextBtn.style.display = 'block';
            submitBtn.style.display = 'none';
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    nextBtn.addEventListener('click', async () => {
        // Se a consulta do CNPJ ainda está em andamento (ex.: usuário digitou e clicou direto em "Próximo"),
        // espera ela terminar antes de validar, em vez de acusar "CNPJ não validado" na hora.
        if (currentStep === 1) {
            const pending = cnpjLookup && cnpjLookup.cnpj === cleanDoc(cnpjInput.value) ? cnpjLookup.promise : null;
            if (pending) {
                nextBtn.disabled = true;
                try { await pending; } finally { nextBtn.disabled = false; }
            }
        }
        if (validateStep(currentStep)) {
            currentStep++;
            showStep(currentStep);
        }
    });

    prevBtn.addEventListener('click', () => {
        if (currentStep > 1) {
            currentStep--;
            showStep(currentStep);
        }
    });

    function validateStep(step) {
        const currentSection = document.getElementById(`section${step}`);
        const inputs = currentSection.querySelectorAll('input[required], select[required]');
        let errors = [];

        inputs.forEach(input => {
            input.classList.remove('input-error');
            if (!input.value.trim()) {
                input.classList.add('input-error');
                errors.push("Campo obrigatório vazio.");
            } else if (input.type === 'email' && !isValidEmail(input.value)) {
                input.classList.add('input-error');
                errors.push("E-mail inválido.");
            } else if (input.type === 'tel' && !isValidPhone(input.value)) {
                input.classList.add('input-error');
                errors.push("Telefone inválido.");
            }
        });

        if (step === 1 && !isDocValidated()) {
            cnpjInput.classList.add('input-error');
            const cleanCnpj = cleanDoc(cnpjInput.value);
            if (cleanCnpj.length === 14) {
                if (!isValidCnpj(cleanCnpj)) {
                    errors.unshift(MSG_CNPJ_INVALIDO);
                } else {
                    cnpjAttempts[cleanCnpj] = (cnpjAttempts[cleanCnpj] || 0) + 1;
                    if (cnpjAttempts[cleanCnpj] >= 2) {
                        openCnpjModal(lastLookupStatus[cleanCnpj]);
                        errors.unshift("Confirme o CNPJ para prosseguir.");
                    } else {
                        errors.unshift("CNPJ não validado.");
                    }
                }
            } else if (cleanCnpj.length === 11) {
                if (isValidCpf(cleanCnpj)) {
                    validatedCnpj = cleanCnpj;
                    cnpjInput.classList.remove('input-error');
                } else {
                    errors.unshift(MSG_CPF_INVALIDO);
                }
            } else {
                errors.unshift("CNPJ/CPF deve ter 11 ou 14 caracteres.");
            }
        }

        if (errors.length > 0) {
            showToast(errors[0]);
            return false;
        }
        return true;
    }

    // --- PREVENT ENTER KEY FORM SUBMISSION ---
    supplierForm.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault(); // Impede o envio indesejado ou comportamentos estranhos
            if (document.activeElement.tagName === 'INPUT') {
                document.activeElement.blur(); // Força a saída do campo para disparar as validações (como a do CNPJ)
            }
        }
    });

    // --- CNPJ AUTOMATION ---
    const MSG_CNPJ_INVALIDO = "CNPJ inválido: confira os caracteres digitados (o dígito verificador não confere).";
    const MSG_CPF_INVALIDO = "CPF inválido: confira os números digitados (o dígito verificador não confere).";
    const CNPJ_TIMEOUT_MS = 5000; // tempo máximo de espera por cada API antes de tentar a próxima

    cnpjInput.addEventListener('input', (e) => {
        cnpjInput.style.borderColor = '#CBD5E0';
        let val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');

        if (val.length <= 11) {
            let x = val.match(/([A-Z0-9]{0,3})([A-Z0-9]{0,3})([A-Z0-9]{0,3})([A-Z0-9]{0,2})/);
            if (x) e.target.value = !x[2] ? x[1] : x[1] + '.' + x[2] + (x[3] ? '.' + x[3] : '') + (x[4] ? '-' + x[4] : '');
        } else {
            let x = val.match(/([A-Z0-9]{0,2})([A-Z0-9]{0,3})([A-Z0-9]{0,3})([A-Z0-9]{0,4})([A-Z0-9]{0,2})/);
            if (x) e.target.value = !x[2] ? x[1] : x[1] + '.' + x[2] + '.' + x[3] + '/' + x[4] + (x[5] ? '-' + x[5] : '');
        }
    });

    // Validação do dígito verificador. Vale para o CNPJ numérico e para o alfanumérico
    // (a partir de 2026): cada caractere vale (código ASCII - 48), então '0'-'9' = 0-9 e 'A'-'Z' = 17-42.
    function isValidCnpj(cnpj) {
        if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
        const calcDigit = (base) => {
            let soma = 0, peso = 2;
            for (let i = base.length - 1; i >= 0; i--) {
                soma += (base.charCodeAt(i) - 48) * peso;
                peso = peso === 9 ? 2 : peso + 1;
            }
            const resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        };
        const d1 = calcDigit(cnpj.slice(0, 12));
        const d2 = calcDigit(cnpj.slice(0, 12) + d1);
        return cnpj.slice(12) === `${d1}${d2}`;
    }

    // Validação do dígito verificador do CPF (somente números; não existe consulta pública de CPF)
    function isValidCpf(cpf) {
        if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
        const calcDigit = (len) => {
            let soma = 0;
            for (let i = 0; i < len; i++) soma += Number(cpf[i]) * (len + 1 - i);
            const resto = (soma * 10) % 11;
            return resto === 10 ? 0 : resto;
        };
        return calcDigit(9) === Number(cpf[9]) && calcDigit(10) === Number(cpf[10]);
    }

    // BrasilAPI e Minha Receita devolvem o mesmo formato (dados abertos da Receita)
    function parseReceitaFormat(d) {
        let regime = '';
        if (d.opcao_pelo_mei) regime = 'MEI';
        else if (d.opcao_pelo_simples) regime = 'Simples Nacional';
        else if (Array.isArray(d.regime_tributario) && d.regime_tributario.length) {
            const ultimo = d.regime_tributario.reduce((a, b) => (b.ano > a.ano ? b : a));
            const forma = String(ultimo.forma_de_tributacao || '').toUpperCase();
            if (forma.includes('PRESUMIDO')) regime = 'Lucro Presumido';
            else if (forma.includes('REAL')) regime = 'Lucro Real';
        }

        let rua = d.logradouro || '';
        const tipo = d.descricao_tipo_de_logradouro || '';
        if (rua && tipo && !rua.toUpperCase().startsWith(tipo.toUpperCase())) rua = `${tipo} ${rua}`;

        return {
            razaoSocial: d.razao_social || d.nome,
            nomeFantasia: d.nome_fantasia,
            cep: d.cep,
            logradouro: joinAddress(rua, d.numero, d.complemento),
            bairro: d.bairro,
            cidade: d.municipio,
            estado: d.uf,
            email: d.email,
            telefone: d.ddd_telefone_1 || d.telefone,
            regime
        };
    }

    // CNPJá (open.cnpja.com) usa outro formato. É uma base independente e atualizada com mais frequência
    function parseCnpjaFormat(d) {
        const company = d.company || {};
        const addr = d.address || {};
        const phone = (d.phones || [])[0];
        const email = (d.emails || [])[0];
        let regime = '';
        if (company.simei && company.simei.optant) regime = 'MEI';
        else if (company.simples && company.simples.optant) regime = 'Simples Nacional';
        return {
            razaoSocial: company.name,
            nomeFantasia: d.alias,
            cep: addr.zip,
            logradouro: joinAddress(addr.street, addr.number, addr.details),
            bairro: addr.district,
            cidade: addr.city,
            estado: addr.state,
            email: email && email.address,
            telefone: phone ? `${phone.area}${phone.number}` : '',
            regime
        };
    }

    const cnpjProviders = [
        { url: (c) => `https://brasilapi.com.br/api/cnpj/v1/${c}`, parse: parseReceitaFormat },
        { url: (c) => `https://minhareceita.org/${c}`, parse: parseReceitaFormat },
        { url: (c) => `https://open.cnpja.com/office/${c}`, parse: parseCnpjaFormat },
    ];

    // Tenta cada API em sequência, cada uma com tempo limite, até uma encontrar o CNPJ.
    // Retorna { status: 'ok' | 'notfound' | 'unavailable', data }
    async function lookupCnpj(cnpj) {
        let notFound = false;
        for (const provider of cnpjProviders) {
            try {
                const response = await fetchWithTimeout(provider.url(cnpj), CNPJ_TIMEOUT_MS);
                if (response.ok) {
                    const data = provider.parse(await response.json());
                    if (data.razaoSocial) return { status: 'ok', data };
                } else if (response.status === 404) {
                    notFound = true; // essa base não tem o CNPJ; as outras ainda podem ter (ex.: CNPJ aberto há pouco)
                }
                // 429 (limite de consultas), 5xx etc.: segue para a próxima API
            } catch (e) {
                // timeout ou erro de rede: segue para a próxima API
            }
        }
        return { status: notFound ? 'notfound' : 'unavailable' };
    }

    let cnpjLookup = null;        // consulta em andamento: { cnpj, promise }
    let lastLookupStatus = {};    // último resultado por CNPJ, para a mensagem do modal

    // Inicia (ou reaproveita) a consulta do CNPJ digitado. Retorna a promise da consulta, ou null se não há o que consultar.
    function startCnpjLookup() {
        const cnpj = cleanDoc(cnpjInput.value);
        if (cnpj.length !== 14 || isDocValidated() || !isValidCnpj(cnpj)) return null;
        if (cnpjLookup && cnpjLookup.cnpj === cnpj) return cnpjLookup.promise;

        const lookup = { cnpj };
        cnpjLookup = lookup;
        showLoading('cnpjLoading', true);
        cnpjInput.style.borderColor = '#CBD5E0';

        lookup.promise = (async () => {
            const result = await lookupCnpj(cnpj);
            if (cnpjLookup !== lookup) return; // outra consulta começou depois desta: descarta
            cnpjLookup = null;
            showLoading('cnpjLoading', false);
            if (cleanDoc(cnpjInput.value) !== cnpj) return; // usuário alterou o número durante a busca: descarta

            lastLookupStatus[cnpj] = result.status;
            if (result.status === 'ok') {
                validatedCnpj = cnpj;
                cnpjInput.classList.remove('input-error');
                applyCnpjData(result.data);
                return;
            }

            cnpjInput.style.borderColor = 'var(--accent-red)';
            cnpjAttempts[cnpj] = (cnpjAttempts[cnpj] || 0) + 1;
            if (cnpjAttempts[cnpj] === 1) {
                showToast(result.status === 'notfound'
                    ? "CNPJ não encontrado na base da Receita. Confira o número."
                    : "Não foi possível consultar o CNPJ agora (serviço de consulta fora do ar).");
            } else {
                openCnpjModal(result.status);
            }
        })();
        return lookup.promise;
    }

    cnpjInput.addEventListener('blur', () => {
        const cnpj = cleanDoc(cnpjInput.value);
        if (cnpj.length === 14 && !isValidCnpj(cnpj)) {
            cnpjInput.style.borderColor = 'var(--accent-red)';
            showToast(MSG_CNPJ_INVALIDO);
            return;
        }
        if (cnpj.length === 11 && !isValidCpf(cnpj)) {
            cnpjInput.style.borderColor = 'var(--accent-red)';
            showToast(MSG_CPF_INVALIDO);
            return;
        }
        startCnpjLookup();
    });

    function applyCnpjData(d) {
        fillField('razaoSocial', d.razaoSocial);
        fillField('nomeFantasia', d.nomeFantasia || d.razaoSocial);
        if (d.cep) {
            const cep = String(d.cep).replace(/\D/g, '');
            fillField('cep', formatCep(cep));
            lastCepLookup = cep; // evita que o ViaCEP sobrescreva o endereço (com número) vindo do CNPJ
        }
        fillField('logradouro', d.logradouro);
        fillField('bairro', d.bairro);
        fillField('cidade', d.cidade);
        fillField('estado', d.estado);
        fillField('email', d.email ? String(d.email).toLowerCase() : '');
        fillField('telefone', formatPhone(d.telefone || ''));
        // Só preenche o regime quando a Receita informa; caso contrário deixa para o usuário escolher
        fillField('regimeTributario', d.regime);
    }

    function openCnpjModal(status) {
        const title = document.getElementById('cnpjModalTitle');
        const text = document.getElementById('cnpjModalText');
        if (status === 'unavailable') {
            title.textContent = 'Consulta de CNPJ indisponível';
            text.textContent = 'O serviço de consulta da Receita não respondeu agora. Se o CNPJ está correto, você pode continuar e preencher os dados manualmente.';
        } else {
            title.textContent = 'CNPJ não encontrado';
            text.textContent = 'Não conseguimos localizar este CNPJ automaticamente. Você tem certeza que o número está correto?';
        }
        document.getElementById('cnpjModal').style.display = 'flex';
    }

    window.confirmCNPJ = (isCorrect) => {
        document.getElementById('cnpjModal').style.display = 'none';
        if (isCorrect) {
            validatedCnpj = cleanDoc(cnpjInput.value);
            showToast("Preencha os dados manualmente.");
            cnpjInput.style.borderColor = '#CBD5E0';
            cnpjInput.classList.remove('input-error');
        } else {
            cnpjInput.value = '';
            cnpjInput.focus();
        }
    };

    // --- OTHER AUTOMATIONS ---
    let lastCepLookup = '';

    cepInput.addEventListener('input', (e) => {
        e.target.value = formatCep(e.target.value.replace(/\D/g, ''));
    });

    cepInput.addEventListener('blur', async () => {
        const cep = cepInput.value.replace(/\D/g, '');
        // Só consulta se o CEP mudou: passar pelo campo sem alterar não apaga o número do endereço
        if (cep.length !== 8 || cep === lastCepLookup) return;
        lastCepLookup = cep;
        showLoading('cepLoading', true);
        try {
            const r = await fetchWithTimeout(`https://viacep.com.br/ws/${cep}/json/`, 7000);
            const d = await r.json();
            if (!d.erro) {
                fillField('logradouro', d.logradouro);
                fillField('bairro', d.bairro);
                fillField('cidade', d.localidade);
                fillField('estado', d.uf);
            }
        } catch (e) { } finally { showLoading('cepLoading', false); }
    });

    // --- TOGGLES & SYNC ---
    document.getElementById('isentoIE').addEventListener('change', (e) => {
        const ie = document.getElementById('inscricaoEstadual');
        ie.value = e.target.checked ? 'ISENTO' : '';
        ie.readOnly = e.target.checked;
        ie.style.backgroundColor = e.target.checked ? '#f1f2f6' : 'var(--white)';
    });

    isencaoSelect.addEventListener('change', (e) => {
        document.getElementById('qualIsencaoGroup').style.display = e.target.value === 'Sim' ? 'flex' : 'none';
    });

    const setupSync = (checkboxId, inputId, sourceId) => {
        const cb = document.getElementById(checkboxId);
        const inp = document.getElementById(inputId);
        const src = document.getElementById(sourceId);
        cb.addEventListener('change', () => {
            if (cb.checked) {
                inp.value = src.value || 'NÃO POSSUO';
                inp.readOnly = true;
                inp.style.backgroundColor = '#f1f2f6';
            } else {
                inp.value = '';
                inp.readOnly = false;
                inp.style.backgroundColor = 'var(--white)';
            }
        });
        src.addEventListener('input', () => { if (cb.checked) inp.value = src.value; });
    };

    setupSync('naoPossuoEmailFin', 'emailFinanceiro', 'email');
    setupSync('naoPossuoTelFin', 'telefoneFinanceiro', 'telefone');
    setupSync('naoPossuoEmailLog', 'emailLogistico', 'email');
    setupSync('naoPossuoTelLog', 'telefoneLogistico', 'telefone');

    // --- MASKS ---
    const phoneMask = (e) => { e.target.value = formatPhone(e.target.value); };
    ['telefone', 'telefoneFinanceiro', 'telefoneLogistico'].forEach(id => {
        document.getElementById(id).addEventListener('input', phoneMask);
    });

    // --- PDF ---
    // Monta a ficha em PDF. Usada tanto no anexo do e-mail quanto no botão "Gerar PDF" do final do cadastro.
    function buildPdf(data) {
        return new Promise((resolve) => {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            let y = 45;

            // Header Background
            doc.setFillColor(236, 22, 43);
            doc.rect(0, 0, 210, 25, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.text("FICHA DE CADASTRO - HIPERROLL", 20, 16);

            const finishPdf = () => {
                const addSect = (t) => {
                    if (y > 260) { doc.addPage(); y = 20; }
                    doc.setFontSize(14); doc.setTextColor(32, 35, 109); doc.setFont("helvetica", "bold"); doc.text(t, 20, y);
                    y += 2; doc.setDrawColor(236, 22, 43); doc.line(20, y, 190, y); y += 8;
                };
                const addF = (l, v) => {
                    if (y > 280) { doc.addPage(); y = 20; }
                    const labelLines = doc.splitTextToSize(`${l}:`, 70);
                    const valueLines = doc.splitTextToSize(String(v || "N/A"), 90);
                    const lineHeight = 7;
                    const lines = Math.max(labelLines.length, valueLines.length);
                    doc.setFontSize(10);
                    for (let i = 0; i < lines; i++) {
                        if (labelLines[i]) {
                            doc.setFont("helvetica", "bold");
                            doc.setTextColor(40, 40, 40);
                            doc.text(labelLines[i], 20, y + (i * lineHeight));
                        }
                        if (valueLines[i]) {
                            doc.setFont("helvetica", "normal");
                            doc.text(valueLines[i], 95, y + (i * lineHeight));
                        }
                    }
                    y += lines * lineHeight;
                };

                addSect("1. DADOS CADASTRAIS");
                addF("Razão Social", data.razaoSocial);
                addF("Nome Fantasia", data.nomeFantasia);
                addF("CNPJ/CPF", data.cnpj);
                addF("Ramo", data.ramo);
                addF("Regime", data.regimeTributario);
                y += 5;

                addSect("2. LOCALIZAÇÃO E CONTATO");
                addF("CEP", data.cep);
                addF("Endereço", data.logradouro);
                addF("Bairro", data.bairro);
                addF("Cidade/UF", `${data.cidade || ''} - ${data.estado || ''}`);
                addF("Telefone", data.telefone);
                addF("E-mail", data.email);
                addF("Representante", data.representante);
                y += 5;

                addSect("3. FINANCEIRO E FISCAL");
                addF("IE", data.inscricaoEstadual);
                addF("Isenção Fiscal?", data.isencaoFiscal);
                if (data.isencaoFiscal === 'Sim') {
                    addF("Tipo de Isenção", data.qualIsencao);
                }
                addF("Forma Pagto", data.formaPagamento);
                addF("Cliente paga boleto de Terceiros?", data.clientePagaBoletos);
                addF("Boleto anexado a NF?", data.boletoAnexadoNF);
                addF("Prazo Pagto", data.prazoPagamento);
                addF("E-mail Fin.", data.emailFinanceiro);
                addF("Tel. Fin.", data.telefoneFinanceiro);
                addF("Status IBS/CBS", data.statusIbsCbs);
                addF("Alteração Regime Tributário 2027?", data.alteracaoRegimeTributario);
                y += 5;

                addSect("4. LOGÍSTICA");
                addF("Receb. NF", data.horarioNF);
                addF("Receb. Mercadoria", data.horarioMercadoria);
                addF("Agendamento?", data.agendamento);
                addF("Tipo de Carga", data.tipoCarga);
                addF("Pagto Descarga?", data.pagamentoDescarga);
                addF("Necessita Chapa?", data.necessidadeChapa);
                addF("Restrições Veíc.?", data.restricoesVeiculo);
                addF("Carga Terceiros?", data.acessoTerceiros);
                addF("E-mail Log.", data.emailLogistico);
                addF("Tel. Log.", data.telefoneLogistico);
                y += 5;

                // SPECIAL OBSERVATIONS SECTION
                if (data.observacoes && data.observacoes.trim() !== "") {
                    addSect("OBSERVAÇÕES IMPORTANTES");
                    doc.setFontSize(10);
                    doc.setFont("helvetica", "normal");
                    doc.setTextColor(60, 60, 60);
                    const splitObs = doc.splitTextToSize(data.observacoes, 170);
                    doc.text(splitObs, 20, y);
                    y += (splitObs.length * 6) + 5;
                }

                resolve(doc);
            };

            // Logo local (mesmo arquivo do topo da página), sem depender de site externo
            const img = new Image();
            img.onload = function () {
                try { doc.addImage(this, 'PNG', 172, 3, 18, 19); } catch (e) { console.error("Error drawing logo:", e); }
                finishPdf();
            };
            img.onerror = function () {
                console.warn("Logo failed to load, generating without it.");
                finishPdf();
            };
            img.src = "Novo-Logotipo-HiperRoll.png";
        });
    }

    window.generatePDF = () => {
        const data = lastSubmittedData; // Use captured data
        buildPdf(data).then(doc => doc.save(`Ficha_Hiperroll_${data.razaoSocial || 'Cadastro'}.pdf`));
    };

    // --- FORM SUBMIT ---
    // Removido EmailJS para usar SMTP direto via PHP (mais seguro)

    supplierForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const btn = document.getElementById('submitBtn');
        const btnText = btn.querySelector('span');
        const btnLoading = document.getElementById('btnLoading');

        btnText.style.display = 'none';
        btnLoading.style.display = 'block';
        btn.disabled = true;

        // CAPTURE DATA FOR EMAIL AND PDF
        const formData = new FormData(supplierForm);
        lastSubmittedData = Object.fromEntries(formData.entries());

        // GERA O PDF (BASE64 PARA O ANEXO) E DEPOIS ENVIA O E-MAIL
        buildPdf(lastSubmittedData).then(doc => {
            const pdfBase64 = doc.output('datauristring').split(',')[1];
            const payload = {
                ...lastSubmittedData,
                pdfAttachment: pdfBase64,
                pdfName: `Ficha_Hiperroll_${lastSubmittedData.razaoSocial.replace(/[^a-z0-9]/gi, '_')}.pdf`
            };

            return fetch('send_email.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
        })
        .then(response => {
            if (!response.ok) throw new Error('Erro na rede');
            return response.json();
        })
        .then(data => {
            if (data.success) {
                console.log('E-mail enviado com sucesso com anexo!');
                showFinalSuccess();
            } else {
                throw new Error(data.message || 'Erro no servidor');
            }
        })
        .catch((error) => {
            console.error('Falha no envio do e-mail:', error);
            showToast("Aviso: Cadastro realizado, mas houve um erro no envio do e-mail com anexo.");
            showFinalSuccess();
        });

        function showFinalSuccess() {
            setTimeout(() => {
                document.getElementById('successModal').style.display = 'flex';
                supplierForm.reset();
                validatedCnpj = '';
                lastCepLookup = '';
                currentStep = 1;
                showStep(1);
                btnText.style.display = 'block';
                btnLoading.style.display = 'none';
                btn.disabled = false;
            }, 1000);
        }
    });

    function showToast(m) {
        const c = document.getElementById('toastContainer');
        // Evita empilhar a mesma mensagem duas vezes (ex.: ao sair do campo e clicar em "Próximo")
        if ([...c.querySelectorAll('.toast-message')].some(el => el.textContent === m)) return;
        const t = document.createElement('div');
        t.className = 'toast';
        t.innerHTML = `<div class="toast-icon">!</div><div class="toast-message"></div>`;
        t.querySelector('.toast-message').textContent = m;
        c.appendChild(t);
        setTimeout(() => { t.classList.add('fade-out'); setTimeout(() => t.remove(), 300); }, 4000);
    }
    function fillField(id, v) {
        const f = document.getElementById(id);
        if (f && v) { f.value = v; f.classList.add('auto-filled'); setTimeout(() => f.classList.remove('auto-filled'), 1500); }
    }
    async function fetchWithTimeout(url, ms) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ms);
        try {
            return await fetch(url, { signal: controller.signal });
        } finally {
            clearTimeout(timer);
        }
    }
    function joinAddress(rua, numero, complemento) {
        if (!rua) return '';
        let addr = rua;
        if (numero) addr += `, ${numero}`;
        if (complemento && String(complemento).trim()) addr += ` - ${String(complemento).trim()}`;
        return addr;
    }
    function formatCep(digits) {
        const x = digits.match(/(\d{0,5})(\d{0,3})/);
        return !x[2] ? x[1] : x[1] + '-' + x[2];
    }
    // Fixo (10 dígitos): (00) 0000-0000 | Celular (11 dígitos): (00) 00000-0000
    function formatPhone(value) {
        const val = String(value).replace(/\D/g, '').substring(0, 11);
        const x = val.length <= 10 ? val.match(/(\d{0,2})(\d{0,4})(\d{0,4})/) : val.match(/(\d{0,2})(\d{0,5})(\d{0,4})/);
        return !x[2] ? x[1] : '(' + x[1] + ') ' + x[2] + (x[3] ? '-' + x[3] : '');
    }
    function showLoading(id, s) { const el = document.getElementById(id); if (el) el.style.display = s ? 'block' : 'none'; }
    function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
    function isValidPhone(p) { return p.replace(/\D/g, '').length >= 10; }
});

function closeModal() { document.getElementById('successModal').style.display = 'none'; }
