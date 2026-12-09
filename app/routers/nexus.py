import random
from datetime import date, datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.database import get_db
from app.models_nexus import (
    NexusBodyZone,
    NexusGlossaryTerm,
    NexusInfraction,
    NexusOrder,
    NexusPermission,
    NexusPractice,
    NexusPracticeHistory,
    NexusProtocol,
    NexusReward,
    NexusRule,
    NexusScene,
    NexusSession,
    NexusState,
    NexusSuggestion,
    NexusToy,
)

router = APIRouter(prefix="/api/nexus", tags=["Nexus"])

_NEXUS_SCHEMA_CHECKED = False

SEVERITY_POINTS = {
    "micro": 1,
    "stubborn": 2,
    "disobedience": 3,
    "defiance": 5,
    "severe": 8,
    # Compatibilidade com registros antigos
    "low": 1,
    "medium": 2,
    "high": 3,
}

RANKS = [
    (0, "Iniciante"),
    (50, "Dedicada"),
    (150, "Obediente"),
    (300, "Devota"),
    (500, "Sob Controle Total"),
]

# Fetiches (pilares conceituais que agrupam práticas e alimentam cenas)
DEFAULT_SUGGESTIONS = [
    # Poder & Dinâmica
    ("Dominação & Submissão (D/s)", "Poder & Dinâmica", "Troca consensual de poder, autoridade e entrega.", None),
    ("Brat & Brat Taming", "Poder & Dinâmica", "Provocação lúdica, desafio controlado e imposição firme de controle.", None),
    ("Ownership (Posse)", "Poder & Dinâmica", "Simbolismo de posse e pertencimento (coleira, marcas, rituais de propriedade).", None),
    ("Serviço & Devoção", "Poder & Dinâmica", "Entrega voltada a servir, cuidar e antecipar comandos.", None),
    ("Controle de Orgasmo", "Poder & Dinâmica", "Domínio sobre excitação, edging, negação (denial) e liberação.", None),
    ("Disciplina & Correção", "Poder & Dinâmica", "Estrutura de regras, cobrança e consequências consensuais.", None),
    ("Pet Play", "Poder & Dinâmica", "Dinâmica lúdica de papéis entre dona e pet.", None),
    # Contenção & Impacto
    ("Bondage", "Contenção & Impacto", "Restrição física e imobilização (algemas, amarras, fita).", None),
    ("Shibari / Kinbaku", "Contenção & Impacto", "Amarrações estéticas e sensoriais com cordas.", None),
    ("Impact Play", "Contenção & Impacto", "Estímulo físico por impacto controlado (mãos, paddle, flogger).", None),
    ("Breath Play", "Contenção & Impacto", "Controle de respiração e pressão lateral — exige negociação estrita.", None),
    # Sensorial
    ("Privação Sensorial", "Sensorial", "Restrição de visão ou audição para amplificar os demais sentidos.", None),
    ("Temperature Play", "Sensorial", "Exploração de contraste térmico (gelo, calor).", None),
    ("Wax Play", "Sensorial", "Estímulo térmico e visual com velas próprias de baixa temperatura.", None),
    ("Sensation Play", "Sensorial", "Contraste de texturas e estímulos sutis (penas, unhas, metal).", None),
    # Corpo & Adoração
    ("Podolatria", "Corpo & Adoração", "Atração e foco dedicado aos pés.", None),
    ("Body Worship", "Corpo & Adoração", "Adoração focada em regiões específicas do corpo.", None),
    ("Marcação (Biting / Bruising)", "Corpo & Adoração", "Atração por mordidas, arranhões e marcas temporárias.", None),
    # Visual & Materiais
    ("Lingerie, Meia-calça & Cinta-liga", "Visual & Materiais", "Estética íntima como gatilho visual e tátil.", None),
    ("Salto Alto & Botas", "Visual & Materiais", "Atração pela postura, som e estética de saltos e botas.", None),
    ("Couro, Látex & Vinil", "Visual & Materiais", "Fetiche por brilho, textura e caimento desses materiais.", None),
    ("Uniformes", "Visual & Materiais", "Estética ligada a autoridade ou papéis definidos.", None),
    ("Espelho & Registro Visual", "Visual & Materiais", "Observação pelo reflexo e registros privados sob comando.", None),
    # Psicológico & Verbal
    ("Praise Kink", "Psicológico & Verbal", "Excitação intensa com elogios, validação e reforço positivo.", None),
    ("Humilhação / Degradação Consensual", "Psicológico & Verbal", "Provocação verbal e rebaixamento estritamente acordado.", None),
    ("Exibicionismo", "Psicológico & Verbal", "Excitação com risco controlado ou comandos discretos em público.", None),
    ("Voyeurismo", "Psicológico & Verbal", "Prazer em observar.", None),
    ("Objectificação Consensual", "Psicológico & Verbal", "Dinâmica de ser usada ou exibida como objeto de posse em cena.", None),
    ("Roleplay", "Psicológico & Verbal", "Encenação estruturada de personagens e hierarquias.", None),
    ("CNC (Consensual Non-Consent)", "Psicológico & Verbal", "Fantasia de perda total de controle com negociação prévia rigorosa.", None),
]

DEFAULT_PRACTICES = [
    ("Dinâmica", "Obediência imediata", "Cumprir ordens diretas sem questionar no momento.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Dinâmica", "Controle de orgasmo / Edging", "Segurar ou liberar o clímax apenas sob comando.", "maybe", "receive", 4, "Controle de Orgasmo"),
    ("Dinâmica", "Negação de orgasmo (Denial)", "Levar ao limite e negar a liberação até outra hora.", "maybe", "receive", 4, "Controle de Orgasmo"),
    ("Dinâmica", "Orgasmo forçado / Múltiplos", "Continuar o estímulo sob comando mesmo após o primeiro clímax.", "maybe", "receive", 4, "Controle de Orgasmo"),
    ("Dinâmica", "Postura de joelhos / Espera", "Ficar em posição definida aguardando autorização.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Dinâmica", "Pedir permissão (falar / tocar-se)", "Solicitar autorização antes de agir durante a cena.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Dinâmica", "Protocolo de tratamento", "Usar forma de tratamento específica em momentos de comando.", "yes", "receive", 2, "Dominação & Submissão (D/s)"),
    ("Dinâmica", "Inspeção corporal", "Avaliação detalhada de postura, roupa ou corpo sob comando.", "maybe", "receive", 3, "Disciplina & Correção"),
    ("Dinâmica", "Brat Taming (domar provocação)", "Lidar com provocações e rebeldia controlada com firmeza.", "yes", "receive", 4, "Brat & Brat Taming"),
    ("Dinâmica", "Controle de olhar", "Definir quando ela deve manter os olhos baixos ou contato visual fixo.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Dinâmica", "Serviço pessoal em cena", "Servir bebida, ajudar a vestir ou cuidar de detalhes sob comando.", "yes", "receive", 2, "Serviço & Devoção"),
    ("Dinâmica", "Controle de toque diário", "Proibir ou liberar que ela se toque fora das sessões.", "maybe", "receive", 4, "Controle de Orgasmo"),
    ("Dinâmica", "Relatório diário (Check-in)", "Enviar resumo do dia, humor e cumprimento das tarefas.", "yes", "receive", 2, "Disciplina & Correção"),
    ("Dinâmica", "Reforço positivo (Praise)", "Recompensar obediência com elogios firmes e afetuosos.", "yes", "receive", 2, "Praise Kink"),
    ("Provocação", "Provocação verbal & tom firme", "Direção rígida, provocações e cobrança de postura.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Provocação", "Tease prolongado", "Aumentar o desejo mantendo controle total do ritmo.", "yes", "receive", 4, "Controle de Orgasmo"),
    ("Provocação", "Comandos discretos em público", "Ordens sutis por mensagem ou olhar fora de casa.", "maybe", "receive", 3, "Exibicionismo"),
    ("Provocação", "Ordens surpresa à distância", "Tarefas ou fotos enviadas ao longo do dia.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Provocação", "Controle de roupa / lingerie", "Escolher o que ela vai vestir no dia ou antes de sair.", "yes", "receive", 2, "Lingerie, Meia-calça & Cinta-liga"),
    ("Provocação", "Sussurros / Dirty talk dirigido", "Narrar exatamente o que vai fazer com ela passo a passo.", "yes", "both", 3, "Dominação & Submissão (D/s)"),
    ("Provocação", "Humilhação leve consensual", "Apenas dentro do tom acordado, sem cruzar para ofensa real.", "maybe", "receive", 4, "Humilhação / Degradação Consensual"),
    ("Sensorial", "Venda nos olhos", "Privação visual para ampliar tato, audição e expectativa.", "yes", "receive", 2, "Privação Sensorial"),
    ("Sensorial", "Privação auditiva (fones)", "Isolar o som externo para foco total no toque.", "maybe", "receive", 2, "Privação Sensorial"),
    ("Sensorial", "Gelo / Contraste térmico", "Uso de gelo ou calor controlado em regiões liberadas.", "maybe", "receive", 2, "Temperature Play"),
    ("Sensorial", "Cera quente (vela própria)", "Pingos de vela de baixa temperatura sobre a pele.", "maybe", "receive", 3, "Wax Play"),
    ("Sensorial", "Toque leve / Penas / Cócegas", "Estímulo lento para gerar antecipação e sensibilidade.", "yes", "receive", 2, "Sensation Play"),
    ("Sensorial", "Arranhões controlados", "Pressão com unhas em costas, ombros ou coxas.", "maybe", "receive", 3, "Marcação (Biting / Bruising)"),
    ("Sensorial", "Mordidas leves / Marcas", "Mordidas controladas respeitando zonas liberadas.", "maybe", "receive", 3, "Marcação (Biting / Bruising)"),
    ("Sensorial", "Roda de Wartenberg (Pinwheel)", "Estímulo metálico pontilhado deslizando sobre a pele.", "maybe", "receive", 3, "Sensation Play"),
    ("Sensorial", "Massagem com óleo / Aquecimento", "Preparação sensorial lenta antes de subir a intensidade.", "yes", "both", 1, "Sensation Play"),
    ("Bondage", "Amarras leves nos pulsos", "Imobilização simples com fita, corda macia ou algemas.", "maybe", "receive", 3, "Bondage"),
    ("Bondage", "Amarras nos tornozelos", "Restrição de movimento nas pernas durante a cena.", "maybe", "receive", 3, "Bondage"),
    ("Bondage", "Coleira & Guia em cena", "Símbolo de entrega e condução durante a sessão.", "maybe", "receive", 3, "Ownership (Posse)"),
    ("Bondage", "Controle de fala / Mordaça", "Silenciar temporariamente durante a cena.", "maybe", "receive", 4, "Bondage"),
    ("Bondage", "Imobilização na cama / cadeira", "Prender braços ou pernas para entrega total.", "maybe", "receive", 4, "Bondage"),
    ("Bondage", "Fita bondage (sem cola)", "Restrição firme que adere apenas a si mesma.", "maybe", "receive", 3, "Bondage"),
    ("Bondage", "Shibari / Cordas decorativas", "Amarrações estéticas em tronco, ombros ou coxas.", "maybe", "receive", 3, "Shibari / Kinbaku"),
    ("Bondage", "Mãos atrás das costas", "Manter os braços presos atrás do corpo.", "maybe", "receive", 3, "Bondage"),
    ("Impacto", "Palmadas / Spanking corretivo", "Impacto controlado em glúteos ou coxas.", "maybe", "receive", 3, "Impact Play"),
    ("Impacto", "Puxão de cabelo / Pegada firme", "Controle físico firme respeitando a sensibilidade.", "yes", "receive", 3, "Dominação & Submissão (D/s)"),
    ("Impacto", "Tapas leves no rosto", "Apenas com consentimento prévio e intensidade combinada.", "maybe", "receive", 4, "Impact Play"),
    ("Impacto", "Paddle / Chibata leve", "Uso de acessório de impacto em intensidade progressiva.", "maybe", "receive", 4, "Impact Play"),
    ("Impacto", "Flogger / Chicote de tiras macias", "Impacto ritmado que mistura sensação pesada e envolvente.", "maybe", "receive", 3, "Impact Play"),
    ("Impacto", "Beliscões controlados", "Estímulo pontual em mamilos, coxas ou cintura.", "maybe", "receive", 3, "Impact Play"),
    ("Impacto", "Pegada no pescoço (Breath play leve)", "Pressão lateral controlada — requer conversa e cuidado máximo.", "maybe", "receive", 5, "Breath Play"),
    ("Impacto", "Grampos / Clamps leves", "Pressão controlada em mamilos ou áreas sensíveis.", "maybe", "receive", 4, "Impact Play"),
    ("Fetiche", "Adoração aos pés", "Atenção, massagem, beijos ou comandos envolvendo pés.", "maybe", "both", 3, "Podolatria"),
    ("Fetiche", "Lingerie / Meia-calça / Salto", "Uso de peças específicas como gatilho visual e tátil.", "yes", "both", 2, "Lingerie, Meia-calça & Cinta-liga"),
    ("Fetiche", "Adoração corporal (Worship)", "Dedicação total a beijar, massagear e servir o corpo.", "yes", "both", 2, "Body Worship"),
    ("Fetiche", "Espelho durante a cena", "Assistir à dinâmica e às reações pelo reflexo.", "maybe", "both", 3, "Espelho & Registro Visual"),
    ("Fetiche", "Fotos / Vídeos privados sob comando", "Registros íntimos feitos sob direção e guardados em sigilo.", "maybe", "both", 3, "Espelho & Registro Visual"),
    ("Fetiche", "Vibrador com controle remoto", "Controlar a intensidade à distância em casa ou fora.", "maybe", "receive", 4, "Controle de Orgasmo"),
    ("Fetiche", "Escrita no corpo (Body writing)", "Escrever palavras ou marcas temporárias na pele.", "maybe", "receive", 3, "Ownership (Posse)"),
    ("Roleplay", "Chefe & Subordinada", "Dinâmica de autoridade e cobrança de resultados.", "maybe", "both", 3, "Roleplay"),
    ("Roleplay", "Professora & Aluna", "Correção de comportamento e lições sob comando.", "maybe", "both", 3, "Roleplay"),
    ("Roleplay", "Desconhecidas / Encontro encenado", "Fingir que estão se conhecendo naquela noite.", "yes", "both", 2, "Roleplay"),
    ("Roleplay", "Interrogatório / Disciplina", "Perguntas diretas com consequências para respostas erradas.", "maybe", "receive", 4, "Roleplay"),
    ("Roleplay", "Pet play leve", "Brincadeira lúdica de entrega, carinho e comandos simples.", "maybe", "receive", 2, "Pet Play"),
]

DEFAULT_RULES = [
    ("Responder com respeito e sem ironia quando estiver em comando", "Comunicação"),
    ("Pedir permissão antes de gozar", "Permissão"),
    ("Avisar quando chegar em casa em segurança", "Rotina"),
    ("Manter a postura quando chamada para conversar sério", "Postura"),
    ("Não questionar uma ordem no meio da cena — conversar depois no aftercare", "Comunicação"),
    ("Usar o semáforo (Verde/Amarelo/Vermelho) com honestidade sempre que precisar", "Postura"),
    ("Cumprir hidratação e autocuidado básico nos dias de protocolo", "Rotina"),
    ("Pedir permissão antes de se tocar quando houver protocolo ativo", "Permissão"),
    ("Não tirar venda, coleira ou amarra sem autorização (exceto em Amarelo/Vermelho)", "Postura"),
    ("Manter o celular no silencioso durante as sessões", "Rotina"),
    ("Sinalizar no app quando concluir uma ordem para validação", "Rotina"),
    ("Nunca esconder desconforto físico ou emocional durante ou após a cena", "Comunicação"),
]

DEFAULT_REWARDS = [
    ("Escolher o filme e o jantar do fim de semana", 30),
    ("Vale 1 desejo livre na próxima cena", 40),
    ("Voucher: Noite de mimo e massagem relaxante", 50),
    ("Passe livre para pular 1 tarefa de rotina", 60),
    ("Voucher: Sessão focada 100% no prazer dela", 80),
    ("Escolher um item novo da Wishlist do Toy Box", 120),
    ("Voucher: Permissão imediata concedida (uso único)", 90),
]

DEFAULT_PROTOCOLS = [
    ("7 dias de check-in noturno pontual às 22h", 7),
    ("7 dias sem responder atravessado (zero brat)", 7),
    ("15 dias pedindo permissão antes de se tocar", 15),
    ("30 dias de consistência total em ordens e regras", 30),
]

DEFAULT_SCENES = [
    (
        "Ritual Sensorial & Entrega",
        "Luz baixa, playlist calma/intensa, água por perto, venda e gelo separados.",
        "Respiração juntas, colocar a venda, comandos curtos de postura e toques leves no pescoço e ombros.",
        "Alternar toque suave, pegada firme, contraste com gelo e provocações verbais mantendo controle do ritmo.",
        "Retirar a venda devagar, água, abraço apertado e conversa calma sobre o que mais deu arrepio.",
        ["Privação Sensorial", "Temperature Play", "Sensation Play"],
    ),
    (
        "Disciplina de Brat (Correção)",
        "Ambiente organizado, definir antes quantos pontos brat serão cobrados.",
        "Cobrança verbal firme olhando nos olhos, postura de joelhos e reconhecimento da infração.",
        "Palmadas corretivas com contagem em voz alta + provocação controlada até baixar a guarda.",
        "Acolhimento intenso, reafirmar o cuidado e validar que a pendência foi zerada.",
        ["Brat & Brat Taming", "Disciplina & Correção", "Impact Play"],
    ),
    (
        "Noite de Edging & Provocação",
        "Sem pressa, celular no silencioso, lubrificante e algemas macias à mão.",
        "Tease lento, controle de respiração e regra clara de pedir permissão para qualquer movimento.",
        "Três ciclos de quase-clímax com pausas forçadas; decidir no final se libera ou guarda para o dia seguinte.",
        "Descanso juntas, hidratação e check-in de energia.",
        ["Controle de Orgasmo", "Bondage"],
    ),
    (
        "Serviço & Adoração",
        "Ambiente confortável, óleo de massagem e música baixa.",
        "Definir postura inicial e ritmo lento de foco total em mim.",
        "Massagem, adoração corporal/pés e comandos diretos premiando a dedicação.",
        "Elogios claros, carinho e troca de papéis para relaxar depois.",
        ["Serviço & Devoção", "Podolatria", "Body Worship", "Praise Kink"],
    ),
]

DEFAULT_TOYS = [
    ("Venda de cetim / blackout", "Sensorial", "Cetim / Algodão", "Lavar à mão com sabão neutro", "owned"),
    ("Algemas macias com velcro/pelúcia", "Bondage", "Tecido reforçado", "Guardar secas e limpas", "owned"),
    ("Óleo de massagem neutro/aromático", "Sensorial", "Óleo vegetal", "Manter fechado longe do sol", "owned"),
    ("Lubrificante à base de água", "Essencial", "Base aquosa", "Conferir validade; compatível com silicone", "owned"),
    ("Corda de algodão macio (5m)", "Bondage", "Algodão", "Verificar nós e guardar enrolada", "wishlist"),
    ("Coleira discreta com argola", "Dinâmica", "Couro sintético", "Limpar com pano úmido", "wishlist"),
    ("Vela de massagem (baixa temperatura)", "Sensorial", "Cera vegetal", "Testar temperatura na mão antes", "wishlist"),
    ("Paddle revestido", "Impacto", "Couro / Silicone", "Higienizar com álcool 70% após uso", "wishlist"),
    ("Flogger macio (tiras de camurça)", "Impacto", "Camurça sintética", "Guardar pendurado para não marcar as tiras", "wishlist"),
    ("Vibrador com controle por app", "Estímulo", "Silicone médico", "Lavar com sabão neutro antes e depois", "wishlist"),
]

DEFAULT_GLOSSARY = [
    ("Estar em Comando (Modo Ativo)", "Estrutura", "Período em que a hierarquia da dinâmica está ligada. Você assume a direção do ritmo, das ordens e da postura dentro do que foi acordado; ela entrega o controle e responde com obediência.", "Pode valer só durante uma cena, um protocolo ou quando você ativar o sinal combinado."),
    ("Entrar na Dinâmica (Sinal de Início)", "Estrutura", "Gatilho combinado que avisa que o modo em comando começou, evitando dúvida entre brincadeira comum e ordem real.", "Ex.: colocar a coleira, mudar o tom ou avisar pelo Nexus."),
    ("Sair da Dinâmica (Encerramento)", "Estrutura", "Acontece no ritual de fechamento da cena (seguido de aftercare), imediatamente ao usar o Vermelho, ou em assuntos reais do dia a dia (saúde, trabalho, família, conversas sérias).", "Fora do modo em comando, vocês voltam ao relacionamento de igual para igual."),
    ("Pausa Técnica", "Estrutura", "Interrupção rápida sem encerrar a cena (beber água, ajustar amarra, ir ao banheiro). Resolvido o detalhe, vocês retomam.", None),
    ("Contrato Vivo", "Estrutura", "Acordo escrito das regras, papéis e limites do casal. É 'vivo' porque pode ser revisado e atualizado sempre que vocês evoluírem.", None),
    ("Semáforo (Verde / Amarelo / Vermelho)", "Segurança", "Verde: tudo certo, pode continuar ou intensificar. Amarelo: reduzir intensidade ou checar como ela está. Vermelho: parar imediatamente, sem questionamento ou punição.", None),
    ("Limite Rígido (Hard Limit)", "Segurança", "Algo que não acontece em hipótese alguma. Não é negociável durante a cena e nunca deve ser testado.", None),
    ("Limite Flexível (Soft Limit)", "Segurança", "Algo que hoje é um 'Talvez' ou gera insegurança, mas que pode ser conversado com calma fora da cena e testado aos poucos se ambas quiserem.", None),
    ("Consentimento Contínuo", "Segurança", "O 'Sim' de hoje não obriga o 'Sim' de amanhã. Qualquer limite pode ser atualizado no Nexus a qualquer momento.", None),
    ("Brat (Pirraça / Provocação)", "Comportamento", "Desobediência lúdica e provocação feita de propósito para chamar atenção ou testar sua reação dentro da dinâmica — diferente de desrespeito real no relacionamento.", None),
    ("Brat Taming", "Comportamento", "Lidar com a provocação dela com firmeza, mantendo o controle e aplicando a correção combinada sem perder a calma.", None),
    ("Correção / Consequência", "Comportamento", "Medida aplicada dentro da dinâmica por infração ou atitude brat. Nunca viola limites rígidos nem vira briga pessoal.", None),
    ("Subspace", "Comportamento", "Estado profundo de entrega, relaxamento e foco no momento presente que a submissa pode atingir durante uma cena bem conduzida.", "Exige atenção redobrada ao aftercare depois."),
    ("Domspace", "Comportamento", "Estado de foco intenso, presença e controle vivido por você enquanto conduz a cena.", None),
    ("Aftercare (Pós-Cena)", "Pós-Cena", "Cuidado obrigatório após a sessão (água, abraço, cobertor, silêncio ou conversa calma) para corpo e mente voltarem ao normal com segurança.", None),
    ("Subdrop", "Pós-Cena", "Queda emocional, cansaço ou sensibilidade que pode surgir 24h a 48h após uma cena intensa pela queda de adrenalina e endorfina.", "Por isso existe o acompanhamento de 24h e 48h no Nexus."),
    ("Domdrop", "Pós-Cena", "Cansaço mental ou emocional do seu lado após segurar a responsabilidade e a condução de uma sessão intensa.", None),
]

DEFAULT_BODY_ZONES = [
    ("cabelo_couro", "Cabelo & Couro Cabeludo", "unknown", None),
    ("rosto_boca", "Rosto, Lábios & Boca", "unknown", None),
    ("orelhas", "Orelhas", "unknown", None),
    ("pescoco_nuca", "Pescoço & Nuca", "unknown", None),
    ("ombros_clavicula", "Ombros & Clavícula", "unknown", None),
    ("bracos", "Braços & Antebraços", "unknown", None),
    ("pulsos_maos", "Pulsos & Mãos", "unknown", None),
    ("busto_mamilos", "Busto & Mamilos", "unknown", None),
    ("costelas_torax", "Costelas & Tórax", "unknown", None),
    ("barriga_cintura", "Abdômen & Cintura", "unknown", None),
    ("costas_lombar", "Costas & Lombar", "unknown", None),
    ("quadril_gluteos", "Quadril & Glúteos", "unknown", None),
    ("intima_frente", "Região Íntima (Frente)", "unknown", None),
    ("intima_tras", "Região Íntima (Trás)", "unknown", None),
    ("coxas_externas", "Coxas (Frente / Lateral)", "unknown", None),
    ("coxas_internas", "Coxas (Parte Interna)", "unknown", None),
    ("joelhos_panturrilhas", "Joelhos & Panturrilhas", "unknown", None),
    ("pes_tornozelos", "Pés & Tornozelos", "unknown", None),
]


def _get_rank(points: int) -> str:
    rank = RANKS[0][1]
    for threshold, name in RANKS:
        if points >= threshold:
            rank = name
    return rank


def _active_brat_points(db: Session) -> int:
    rows = db.query(NexusInfraction.points).filter(NexusInfraction.status != "corrected").all()
    return sum((r[0] or 0) for r in rows)


def _parse_id_list(raw: Optional[str]) -> List[int]:
    if not raw:
        return []
    return [int(x) for x in raw.split(",") if x.strip().isdigit()]


def _serialize_id_list(ids: Optional[List[int]]) -> str:
    if not ids:
        return ""
    return ",".join(str(i) for i in dict.fromkeys(ids))


def _ensure_schema(db: Session) -> None:
    global _NEXUS_SCHEMA_CHECKED
    if _NEXUS_SCHEMA_CHECKED:
        return
    inspector = inspect(db.bind)
    tables = set(inspector.get_table_names())

    if "nexus_body_zones" in tables:
        cols = {c["name"] for c in inspector.get_columns("nexus_body_zones")}
        if "sub_notes" not in cols:
            db.execute(text("ALTER TABLE nexus_body_zones ADD COLUMN sub_notes VARCHAR(260)"))
            db.commit()

    if "nexus_practices" in tables:
        cols = {c["name"] for c in inspector.get_columns("nexus_practices")}
        if "fetish_id" not in cols:
            db.execute(text("ALTER TABLE nexus_practices ADD COLUMN fetish_id INTEGER"))
            db.commit()

    if "nexus_scenes" in tables:
        cols = {c["name"] for c in inspector.get_columns("nexus_scenes")}
        if "fetish_ids" not in cols:
            db.execute(text("ALTER TABLE nexus_scenes ADD COLUMN fetish_ids VARCHAR(200) DEFAULT ''"))
            db.commit()

    _NEXUS_SCHEMA_CHECKED = True


def _ensure_state(db: Session) -> NexusState:
    st = db.query(NexusState).first()
    if not st:
        st = NexusState()
        db.add(st)
        db.commit()
        db.refresh(st)
    return st


def _ensure_defaults(db: Session) -> None:
    _ensure_schema(db)
    existing_keys = {z.zone_key for z in db.query(NexusBodyZone.zone_key).all()}
    added = False
    for key, label, st_val, notes in DEFAULT_BODY_ZONES:
        if key not in existing_keys:
            db.add(NexusBodyZone(zone_key=key, label=label, status=st_val, notes=notes))
            added = True
    if added:
        db.commit()


def _seed_full_catalog(db: Session) -> dict:
    _ensure_defaults(db)
    counts = {
        "suggestions": 0, "practices": 0, "rules": 0,
        "rewards": 0, "protocols": 0, "scenes": 0, "toys": 0, "glossary": 0,
    }

    existing_suggs = {s.title.lower(): s for s in db.query(NexusSuggestion).all()}
    for title, cat, details, priv in DEFAULT_SUGGESTIONS:
        if title.lower() not in existing_suggs:
            db.add(NexusSuggestion(title=title, category=cat, details=details, private_notes=priv, visible_to_sub=True))
            counts["suggestions"] += 1
    db.commit()

    fetish_map = {s.title.lower(): s.id for s in db.query(NexusSuggestion).all()}

    existing_pracs = {p.name.lower(): p for p in db.query(NexusPractice).all()}
    for cat, name, desc, resp, direction, inten, f_title in DEFAULT_PRACTICES:
        fid = fetish_map.get(f_title.lower()) if f_title else None
        if name.lower() not in existing_pracs:
            db.add(NexusPractice(
                category=cat, name=name, description=desc, response=resp,
                direction=direction, intensity=inten, fetish_id=fid, visible_to_sub=True,
            ))
            counts["practices"] += 1
        elif existing_pracs[name.lower()].fetish_id is None and fid is not None:
            existing_pracs[name.lower()].fetish_id = fid

    existing_rules = {r.title.lower() for r in db.query(NexusRule.title).all()}
    for title, cat in DEFAULT_RULES:
        if title.lower() not in existing_rules:
            db.add(NexusRule(title=title, category=cat, visible_to_sub=True))
            counts["rules"] += 1

    existing_rewards = {rw.title.lower() for rw in db.query(NexusReward.title).all()}
    for title, cost in DEFAULT_REWARDS:
        if title.lower() not in existing_rewards:
            db.add(NexusReward(title=title, cost_points=cost, visible_to_sub=True))
            counts["rewards"] += 1

    existing_protos = {pr.title.lower() for pr in db.query(NexusProtocol.title).all()}
    for title, days in DEFAULT_PROTOCOLS:
        if title.lower() not in existing_protos:
            db.add(NexusProtocol(title=title, duration_days=days, visible_to_sub=True))
            counts["protocols"] += 1

    existing_scenes = {sc.title.lower(): sc for sc in db.query(NexusScene).all()}
    for title, prep, warm, main, after, f_titles in DEFAULT_SCENES:
        fids = [fetish_map[t.lower()] for t in f_titles if t.lower() in fetish_map]
        fids_str = _serialize_id_list(fids)
        if title.lower() not in existing_scenes:
            db.add(NexusScene(
                title=title, prep_notes=prep, warmup_notes=warm,
                main_notes=main, aftercare_notes=after, fetish_ids=fids_str, visible_to_sub=False,
            ))
            counts["scenes"] += 1
        elif not existing_scenes[title.lower()].fetish_ids and fids_str:
            existing_scenes[title.lower()].fetish_ids = fids_str

    existing_toys = {t.name.lower() for t in db.query(NexusToy.name).all()}
    for name, cat, mat, care, st_val in DEFAULT_TOYS:
        if name.lower() not in existing_toys:
            db.add(NexusToy(name=name, category=cat, material=mat, care_notes=care, status=st_val, visible_to_sub=True))
            counts["toys"] += 1

    existing_terms = {g.term.lower() for g in db.query(NexusGlossaryTerm.term).all()}
    for term, cat, defn, ex in DEFAULT_GLOSSARY:
        if term.lower() not in existing_terms:
            db.add(NexusGlossaryTerm(term=term, category=cat, definition=defn, example=ex, visible_to_sub=True))
            counts["glossary"] += 1

    db.commit()
    return counts


# ==================== SCHEMAS ====================

class ClearRequest(BaseModel):
    scope: Literal["all", "practices", "rules", "suggestions", "scenes", "toys", "dynamics", "body_zones", "glossary"] = "all"


class NexusStateUpdate(BaseModel):
    safeword: Optional[Literal["green", "yellow", "red"]] = None
    mood_domme: Optional[str] = Field(default=None, max_length=60)
    mood_sub: Optional[str] = Field(default=None, max_length=60)
    pulse_from: Optional[Literal["domme", "sub"]] = None
    points_delta: Optional[int] = None
    contract_text: Optional[str] = None
    accept_contract: Optional[bool] = None


class InfractionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=220)
    severity: Literal["micro", "stubborn", "disobedience", "defiance", "severe"] = "disobedience"
    infraction_date: date = Field(default_factory=date.today)
    consequence: str = Field(..., min_length=1, max_length=300)
    private_notes: Optional[str] = None
    visible_to_sub: bool = True


class InfractionUpdate(BaseModel):
    status: Optional[Literal["pending", "in_progress", "corrected"]] = None
    visible_to_sub: Optional[bool] = None
    consequence: Optional[str] = Field(default=None, max_length=300)
    private_notes: Optional[str] = None


class BratPayRequest(BaseModel):
    points: int = Field(..., ge=1, le=50)


class RuleCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    category: str = Field(default="Postura", max_length=40)
    visible_to_sub: bool = True


class RuleUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    category: Optional[str] = Field(default=None, max_length=40)
    visible_to_sub: Optional[bool] = None


class OrderCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    deadline: Optional[str] = Field(default=None, max_length=80)
    points_reward: int = Field(default=10, ge=0, le=500)
    visible_to_sub: bool = True


class OrderUpdate(BaseModel):
    status: Optional[Literal["pending", "done"]] = None
    sub_done: Optional[bool] = None
    visible_to_sub: Optional[bool] = None


class ProtocolCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=220)
    duration_days: int = Field(default=7, ge=1, le=365)
    visible_to_sub: bool = True


class ProtocolUpdate(BaseModel):
    current_day: Optional[int] = Field(default=None, ge=0)
    status: Optional[Literal["active", "completed", "failed"]] = None
    visible_to_sub: Optional[bool] = None


class RewardCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    cost_points: int = Field(default=30, ge=1, le=5000)
    visible_to_sub: bool = True


class RewardUpdate(BaseModel):
    visible_to_sub: Optional[bool] = None


class PermissionCreate(BaseModel):
    request_text: str = Field(..., min_length=1, max_length=240)


class PermissionRespond(BaseModel):
    status: Literal["granted", "denied", "conditional"]
    condition_text: Optional[str] = Field(default=None, max_length=240)


class PracticeCreate(BaseModel):
    category: str = Field(default="Dinâmica", max_length=60)
    name: str = Field(..., min_length=1, max_length=160)
    description: Optional[str] = None
    response: Literal["yes", "maybe", "no"] = "maybe"
    direction: Literal["receive", "give", "both"] = "both"
    intensity: int = Field(default=3, ge=1, le=5)
    fetish_id: Optional[int] = None
    visible_to_sub: bool = True


class PracticeUpdate(BaseModel):
    category: Optional[str] = Field(default=None, max_length=60)
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = None
    response: Optional[Literal["yes", "maybe", "no"]] = None
    direction: Optional[Literal["receive", "give", "both"]] = None
    intensity: Optional[int] = Field(default=None, ge=1, le=5)
    fetish_id: Optional[int] = None
    visible_to_sub: Optional[bool] = None
    changed_by: Literal["domme", "sub"] = "domme"


class BodyZoneUpdate(BaseModel):
    status: Optional[Literal["green", "yellow", "red", "unknown"]] = None
    notes: Optional[str] = Field(default=None, max_length=260)
    sub_notes: Optional[str] = Field(default=None, max_length=260)


class SuggestionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(default="Poder & Dinâmica", max_length=60)
    details: Optional[str] = None
    private_notes: Optional[str] = None
    visible_to_sub: bool = True


class SuggestionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    category: Optional[str] = Field(default=None, max_length=60)
    details: Optional[str] = None
    private_notes: Optional[str] = None
    visible_to_sub: Optional[bool] = None


class SuggestionReply(BaseModel):
    sub_reply: Literal["pending", "love", "talk", "not_yet"]
    sub_comment: Optional[str] = Field(default=None, max_length=240)


class SceneCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=180)
    prep_notes: Optional[str] = None
    warmup_notes: Optional[str] = None
    main_notes: Optional[str] = None
    aftercare_notes: Optional[str] = None
    fetish_ids: List[int] = Field(default_factory=list)
    visible_to_sub: bool = False


class SceneUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    prep_notes: Optional[str] = None
    warmup_notes: Optional[str] = None
    main_notes: Optional[str] = None
    aftercare_notes: Optional[str] = None
    fetish_ids: Optional[List[int]] = None
    visible_to_sub: Optional[bool] = None


class SessionCreate(BaseModel):
    session_date: date = Field(default_factory=date.today)
    title: str = Field(..., min_length=1, max_length=180)
    pre_energy: int = Field(default=4, ge=1, le=5)
    pre_mood: Optional[str] = Field(default=None, max_length=80)
    pre_sensitivity: Optional[str] = Field(default=None, max_length=80)
    pre_need: Optional[str] = Field(default=None, max_length=200)
    aftercare_kit: str = Field(default="Acolhimento Intenso", max_length=80)
    post_worked: Optional[str] = None
    post_adjust: Optional[str] = None
    is_hall_of_fame: bool = False
    private_notes: Optional[str] = None
    visible_to_sub: bool = True


class SessionUpdate(BaseModel):
    subdrop_24h: Optional[str] = Field(default=None, max_length=240)
    subdrop_48h: Optional[str] = Field(default=None, max_length=240)
    is_hall_of_fame: Optional[bool] = None
    visible_to_sub: Optional[bool] = None


class ToyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    category: str = Field(default="Acessório", max_length=60)
    material: Optional[str] = Field(default=None, max_length=80)
    care_notes: Optional[str] = Field(default=None, max_length=240)
    status: Literal["owned", "wishlist"] = "owned"
    link: Optional[str] = Field(default=None, max_length=400)
    visible_to_sub: bool = True


class ToyUpdate(BaseModel):
    status: Optional[Literal["owned", "wishlist"]] = None
    visible_to_sub: Optional[bool] = None


class GlossaryCreate(BaseModel):
    term: str = Field(..., min_length=1, max_length=120)
    category: str = Field(default="Estrutura", max_length=60)
    definition: str = Field(..., min_length=1)
    example: Optional[str] = Field(default=None, max_length=260)
    visible_to_sub: bool = True


class GlossaryUpdate(BaseModel):
    term: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category: Optional[str] = Field(default=None, max_length=60)
    definition: Optional[str] = None
    example: Optional[str] = Field(default=None, max_length=260)
    visible_to_sub: Optional[bool] = None


# ==================== SEED, CLEAR & RESUMO ====================

@router.post("/seed")
def seed_nexus_catalog(db: Session = Depends(get_db)):
    added = _seed_full_catalog(db)
    return {"ok": True, "added": added}


@router.post("/clear")
def clear_nexus_data(payload: ClearRequest, db: Session = Depends(get_db)):
    s = payload.scope
    if s in ("all", "practices"):
        db.query(NexusPractice).delete()
        db.query(NexusPracticeHistory).delete()
    if s in ("all", "rules"):
        db.query(NexusRule).delete()
    if s in ("all", "suggestions"):
        db.query(NexusSuggestion).delete()
    if s in ("all", "scenes"):
        db.query(NexusScene).delete()
    if s in ("all", "toys"):
        db.query(NexusToy).delete()
    if s in ("all", "glossary"):
        db.query(NexusGlossaryTerm).delete()
    if s in ("all", "dynamics"):
        db.query(NexusProtocol).delete()
        db.query(NexusReward).delete()
    if s in ("all", "body_zones"):
        for z in db.query(NexusBodyZone).all():
            z.status = "unknown"
            z.notes = None
            z.sub_notes = None
    db.commit()
    return {"ok": True}


@router.get("/summary")
def get_nexus_summary(
    role: Literal["domme", "sub"] = Query(default="domme"),
    db: Session = Depends(get_db),
):
    st = _ensure_state(db)
    _ensure_defaults(db)
    brat_pts = _active_brat_points(db)

    inf_q = db.query(NexusInfraction).order_by(NexusInfraction.id.desc())
    rule_q = db.query(NexusRule).order_by(NexusRule.id.asc())
    order_q = db.query(NexusOrder).order_by(NexusOrder.id.desc())
    proto_q = db.query(NexusProtocol).order_by(NexusProtocol.id.desc())
    reward_q = db.query(NexusReward).order_by(NexusReward.cost_points.asc(), NexusReward.id.asc())
    perm_q = db.query(NexusPermission).order_by(NexusPermission.id.desc()).limit(20)
    prac_q = db.query(NexusPractice).order_by(NexusPractice.category.asc(), NexusPractice.id.asc())
    hist_q = db.query(NexusPracticeHistory).order_by(NexusPracticeHistory.id.desc()).limit(30)
    zones_q = db.query(NexusBodyZone).order_by(NexusBodyZone.id.asc())
    sugg_q = db.query(NexusSuggestion).order_by(NexusSuggestion.category.asc(), NexusSuggestion.id.asc())
    scene_q = db.query(NexusScene).order_by(NexusScene.id.desc())
    sess_q = db.query(NexusSession).order_by(NexusSession.session_date.desc(), NexusSession.id.desc())
    toy_q = db.query(NexusToy).order_by(NexusToy.status.asc(), NexusToy.id.desc())
    gloss_q = db.query(NexusGlossaryTerm).order_by(NexusGlossaryTerm.category.asc(), NexusGlossaryTerm.id.asc())

    if role == "sub":
        inf_q = inf_q.filter(NexusInfraction.visible_to_sub.is_(True))
        rule_q = rule_q.filter(NexusRule.visible_to_sub.is_(True))
        order_q = order_q.filter(NexusOrder.visible_to_sub.is_(True))
        proto_q = proto_q.filter(NexusProtocol.visible_to_sub.is_(True))
        reward_q = reward_q.filter(NexusReward.visible_to_sub.is_(True))
        prac_q = prac_q.filter(NexusPractice.visible_to_sub.is_(True))
        sugg_q = sugg_q.filter(NexusSuggestion.visible_to_sub.is_(True))
        scene_q = scene_q.filter(NexusScene.visible_to_sub.is_(True))
        sess_q = sess_q.filter(NexusSession.visible_to_sub.is_(True))
        toy_q = toy_q.filter(NexusToy.visible_to_sub.is_(True))
        gloss_q = gloss_q.filter(NexusGlossaryTerm.visible_to_sub.is_(True))

    return {
        "state": {
            "safeword": st.safeword,
            "mood_domme": st.mood_domme,
            "mood_sub": st.mood_sub,
            "sub_points": st.sub_points,
            "sub_rank": _get_rank(st.sub_points),
            "brat_points": brat_pts,
            "orgasm_locked": brat_pts >= 5,
            "shop_locked": brat_pts >= 5,
            "correction_required": brat_pts >= 10,
            "last_pulse_from": st.last_pulse_from,
            "last_pulse_at": st.last_pulse_at.strftime("%d/%m %H:%M") if st.last_pulse_at else None,
            "contract_text": st.contract_text,
            "contract_accepted_at": st.contract_accepted_at.strftime("%d/%m/%Y %H:%M") if st.contract_accepted_at else None,
        },
        "infractions": [
            {
                "id": i.id, "title": i.title, "severity": i.severity, "points": i.points,
                "infraction_date": i.infraction_date.isoformat(), "consequence": i.consequence,
                "private_notes": None if role == "sub" else i.private_notes,
                "status": i.status, "visible_to_sub": i.visible_to_sub,
            }
            for i in inf_q.all()
        ],
        "rules": [
            {"id": r.id, "title": r.title, "category": r.category, "visible_to_sub": r.visible_to_sub}
            for r in rule_q.all()
        ],
        "orders": [
            {
                "id": o.id, "title": o.title, "deadline": o.deadline,
                "points_reward": o.points_reward, "status": o.status,
                "sub_done": o.sub_done, "visible_to_sub": o.visible_to_sub,
            }
            for o in order_q.all()
        ],
        "protocols": [
            {
                "id": pr.id, "title": pr.title, "duration_days": pr.duration_days,
                "current_day": pr.current_day, "status": pr.status, "visible_to_sub": pr.visible_to_sub,
            }
            for pr in proto_q.all()
        ],
        "rewards": [
            {
                "id": rw.id, "title": rw.title, "cost_points": rw.cost_points,
                "redeemed_count": rw.redeemed_count, "visible_to_sub": rw.visible_to_sub,
            }
            for rw in reward_q.all()
        ],
        "permissions": [
            {
                "id": p.id, "request_text": p.request_text, "status": p.status,
                "condition_text": p.condition_text, "created_at": p.created_at.strftime("%d/%m %H:%M"),
            }
            for p in perm_q.all()
        ],
        "practices": [
            {
                "id": prc.id, "category": prc.category, "name": prc.name,
                "description": prc.description, "response": prc.response,
                "direction": prc.direction, "intensity": prc.intensity,
                "fetish_id": prc.fetish_id, "visible_to_sub": prc.visible_to_sub,
            }
            for prc in prac_q.all()
        ],
        "practice_history": [
            {
                "id": h.id, "practice_name": h.practice_name, "change_summary": h.change_summary,
                "changed_by": h.changed_by, "created_at": h.created_at.strftime("%d/%m %H:%M"),
            }
            for h in hist_q.all()
        ],
        "body_zones": [
            {
                "id": z.id, "zone_key": z.zone_key, "label": z.label,
                "status": z.status, "notes": z.notes, "sub_notes": z.sub_notes,
            }
            for z in zones_q.all()
        ],
        "suggestions": [
            {
                "id": s.id, "title": s.title, "category": s.category, "details": s.details,
                "private_notes": None if role == "sub" else s.private_notes,
                "sub_reply": s.sub_reply, "sub_comment": s.sub_comment, "visible_to_sub": s.visible_to_sub,
            }
            for s in sugg_q.all()
        ],
        "scenes": [
            {
                "id": sc.id, "title": sc.title, "prep_notes": sc.prep_notes,
                "warmup_notes": sc.warmup_notes, "main_notes": sc.main_notes,
                "aftercare_notes": sc.aftercare_notes,
                "fetish_ids": _parse_id_list(sc.fetish_ids),
                "visible_to_sub": sc.visible_to_sub,
            }
            for sc in scene_q.all()
        ],
        "sessions": [
            {
                "id": ss.id, "session_date": ss.session_date.isoformat(), "title": ss.title,
                "pre_energy": ss.pre_energy, "pre_mood": ss.pre_mood,
                "pre_sensitivity": ss.pre_sensitivity, "pre_need": ss.pre_need,
                "aftercare_kit": ss.aftercare_kit, "post_worked": ss.post_worked,
                "post_adjust": ss.post_adjust, "subdrop_24h": ss.subdrop_24h,
                "subdrop_48h": ss.subdrop_48h, "is_hall_of_fame": ss.is_hall_of_fame,
                "private_notes": None if role == "sub" else ss.private_notes,
                "visible_to_sub": ss.visible_to_sub,
            }
            for ss in sess_q.all()
        ],
        "toys": [
            {
                "id": t.id, "name": t.name, "category": t.category, "material": t.material,
                "care_notes": t.care_notes, "status": t.status, "link": t.link,
                "visible_to_sub": t.visible_to_sub,
            }
            for t in toy_q.all()
        ],
        "glossary": [
            {
                "id": g.id, "term": g.term, "category": g.category,
                "definition": g.definition, "example": g.example, "visible_to_sub": g.visible_to_sub,
            }
            for g in gloss_q.all()
        ],
    }


@router.patch("/state")
def update_nexus_state(payload: NexusStateUpdate, db: Session = Depends(get_db)):
    st = _ensure_state(db)
    if payload.safeword is not None:
        st.safeword = payload.safeword
    if payload.mood_domme is not None:
        st.mood_domme = payload.mood_domme
    if payload.mood_sub is not None:
        st.mood_sub = payload.mood_sub
    if payload.pulse_from is not None:
        st.last_pulse_from = payload.pulse_from
        st.last_pulse_at = datetime.now()
    if payload.points_delta is not None:
        st.sub_points = max(0, st.sub_points + payload.points_delta)
    if payload.contract_text is not None:
        st.contract_text = payload.contract_text
        st.contract_accepted_at = None
    if payload.accept_contract:
        st.contract_accepted_at = datetime.now()
    db.commit()
    return {"ok": True, "sub_points": st.sub_points}


# ==================== INFRAÇÕES, DÍVIDA BRAT, REGRAS, ORDENS, PROTOCOLOS, LOJA, PERMISSÕES ====================

@router.post("/infractions", status_code=status.HTTP_201_CREATED)
def create_infraction(payload: InfractionCreate, db: Session = Depends(get_db)):
    item = NexusInfraction(
        title=payload.title, severity=payload.severity, points=SEVERITY_POINTS[payload.severity],
        infraction_date=payload.infraction_date, consequence=payload.consequence,
        private_notes=payload.private_notes, visible_to_sub=payload.visible_to_sub,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/infractions/{item_id}")
def update_infraction(item_id: int, payload: InfractionUpdate, db: Session = Depends(get_db)):
    item = db.query(NexusInfraction).filter(NexusInfraction.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Infração não encontrada.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, val)
    db.commit()
    return {"ok": True}


@router.post("/brat/pay")
def pay_brat_debt(payload: BratPayRequest, db: Session = Depends(get_db)):
    pending = (
        db.query(NexusInfraction)
        .filter(NexusInfraction.status != "corrected")
        .order_by(NexusInfraction.id.asc())
        .all()
    )
    if not pending:
        raise HTTPException(status_code=400, detail="Não há pontos brat em aberto para abater.")

    remaining = payload.points
    for inf in pending:
        if remaining <= 0:
            break
        pts = inf.points or 1
        if remaining >= pts:
            remaining -= pts
            inf.points = 0
            inf.status = "corrected"
        else:
            inf.points = pts - remaining
            remaining = 0

    db.commit()
    return {"ok": True, "brat_points": _active_brat_points(db)}


@router.delete("/infractions/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_infraction(item_id: int, db: Session = Depends(get_db)):
    item = db.query(NexusInfraction).filter(NexusInfraction.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Infração não encontrada.")
    db.delete(item)
    db.commit()


@router.post("/rules", status_code=status.HTTP_201_CREATED)
def create_rule(payload: RuleCreate, db: Session = Depends(get_db)):
    rule = NexusRule(**payload.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return {"id": rule.id}


@router.patch("/rules/{rule_id}")
def update_rule(rule_id: int, payload: RuleUpdate, db: Session = Depends(get_db)):
    rule = db.query(NexusRule).filter(NexusRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Regra não encontrada.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(rule, field, val)
    db.commit()
    return {"ok": True}


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.query(NexusRule).filter(NexusRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Regra não encontrada.")
    db.delete(rule)
    db.commit()


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    order = NexusOrder(**payload.model_dump())
    db.add(order)
    db.commit()
    db.refresh(order)
    return {"id": order.id}


@router.patch("/orders/{order_id}")
def update_order(order_id: int, payload: OrderUpdate, db: Session = Depends(get_db)):
    order = db.query(NexusOrder).filter(NexusOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Ordem não encontrada.")
    was_done = order.status == "done"
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(order, field, val)
    if not was_done and order.status == "done":
        st = _ensure_state(db)
        st.sub_points += order.points_reward
    db.commit()
    return {"ok": True}


@router.post("/orders/{order_id}/fail")
def fail_order_to_infraction(order_id: int, db: Session = Depends(get_db)):
    order = db.query(NexusOrder).filter(NexusOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Ordem não encontrada.")
    inf = NexusInfraction(
        title=f"Descumpriu ordem: {order.title}", severity="disobedience", points=3,
        infraction_date=date.today(), consequence="Definir correção ou bloqueio de orgasmo",
        private_notes="Gerada automaticamente a partir de ordem descumprida.", visible_to_sub=True,
    )
    db.add(inf)
    db.delete(order)
    db.commit()
    return {"infraction_id": inf.id}


@router.delete("/orders/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_order(order_id: int, db: Session = Depends(get_db)):
    order = db.query(NexusOrder).filter(NexusOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Ordem não encontrada.")
    db.delete(order)
    db.commit()


@router.post("/protocols", status_code=status.HTTP_201_CREATED)
def create_protocol(payload: ProtocolCreate, db: Session = Depends(get_db)):
    item = NexusProtocol(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/protocols/{proto_id}")
def update_protocol(proto_id: int, payload: ProtocolUpdate, db: Session = Depends(get_db)):
    item = db.query(NexusProtocol).filter(NexusProtocol.id == proto_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Protocolo não encontrado.")
    if payload.current_day is not None:
        item.current_day = min(payload.current_day, item.duration_days)
        if item.current_day >= item.duration_days:
            item.status = "completed"
    if payload.status is not None:
        item.status = payload.status
    if payload.visible_to_sub is not None:
        item.visible_to_sub = payload.visible_to_sub
    db.commit()
    return {"ok": True}


@router.delete("/protocols/{proto_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_protocol(proto_id: int, db: Session = Depends(get_db)):
    item = db.query(NexusProtocol).filter(NexusProtocol.id == proto_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Protocolo não encontrado.")
    db.delete(item)
    db.commit()


@router.post("/rewards", status_code=status.HTTP_201_CREATED)
def create_reward(payload: RewardCreate, db: Session = Depends(get_db)):
    item = NexusReward(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/rewards/{reward_id}")
def update_reward(reward_id: int, payload: RewardUpdate, db: Session = Depends(get_db)):
    reward = db.query(NexusReward).filter(NexusReward.id == reward_id).first()
    if not reward:
        raise HTTPException(status_code=404, detail="Recompensa não encontrada.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(reward, field, val)
    db.commit()
    return {"ok": True}


@router.post("/rewards/{reward_id}/redeem")
def redeem_reward(reward_id: int, db: Session = Depends(get_db)):
    if _active_brat_points(db) >= 5:
        raise HTTPException(status_code=400, detail="Loja travada: dívida brat ativa (5+ pts). Pague ou corrija antes de resgatar.")
    reward = db.query(NexusReward).filter(NexusReward.id == reward_id).first()
    if not reward:
        raise HTTPException(status_code=404, detail="Recompensa não encontrada.")
    st = _ensure_state(db)
    if st.sub_points < reward.cost_points:
        raise HTTPException(status_code=400, detail="Pontos insuficientes para resgatar.")
    st.sub_points -= reward.cost_points
    reward.redeemed_count += 1
    db.commit()
    return {"sub_points": st.sub_points}


@router.delete("/rewards/{reward_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reward(reward_id: int, db: Session = Depends(get_db)):
    item = db.query(NexusReward).filter(NexusReward.id == reward_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Recompensa não encontrada.")
    db.delete(item)
    db.commit()


@router.post("/permissions", status_code=status.HTTP_201_CREATED)
def create_permission(payload: PermissionCreate, db: Session = Depends(get_db)):
    item = NexusPermission(request_text=payload.request_text)
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/permissions/{perm_id}")
def respond_permission(perm_id: int, payload: PermissionRespond, db: Session = Depends(get_db)):
    item = db.query(NexusPermission).filter(NexusPermission.id == perm_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Pedido não encontrado.")
    item.status = payload.status
    item.condition_text = payload.condition_text
    item.responded_at = datetime.now()
    db.commit()
    return {"ok": True}


# ==================== CHECKLIST, MAPA CORPORAL, FETICHES & CENAS ====================

@router.post("/practices", status_code=status.HTTP_201_CREATED)
def create_practice(payload: PracticeCreate, db: Session = Depends(get_db)):
    prc = NexusPractice(**payload.model_dump())
    db.add(prc)
    db.commit()
    db.refresh(prc)
    return {"id": prc.id}


@router.patch("/practices/{prc_id}")
def update_practice(prc_id: int, payload: PracticeUpdate, db: Session = Depends(get_db)):
    prc = db.query(NexusPractice).filter(NexusPractice.id == prc_id).first()
    if not prc:
        raise HTTPException(status_code=404, detail="Prática não encontrada.")

    changes = []
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] != prc.name:
        prc.name = data["name"]
    if "category" in data and data["category"] != prc.category:
        prc.category = data["category"]
    if "description" in data:
        prc.description = data["description"]
    if "fetish_id" in data:
        prc.fetish_id = data["fetish_id"]
    if "response" in data and data["response"] != prc.response:
        changes.append(f"Resposta: {prc.response} → {data['response']}")
        prc.response = data["response"]
    if "direction" in data and data["direction"] != prc.direction:
        changes.append(f"Direção: {prc.direction} → {data['direction']}")
        prc.direction = data["direction"]
    if "intensity" in data and data["intensity"] != prc.intensity:
        changes.append(f"Intensidade: {prc.intensity}/5 → {data['intensity']}/5")
        prc.intensity = data["intensity"]
    if "visible_to_sub" in data:
        prc.visible_to_sub = data["visible_to_sub"]

    prc.updated_at = datetime.now()

    if changes:
        db.add(NexusPracticeHistory(
            practice_id=prc.id, practice_name=prc.name,
            change_summary=" · ".join(changes), changed_by=payload.changed_by,
        ))

    db.commit()
    return {"ok": True}


@router.delete("/practices/{prc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_practice(prc_id: int, db: Session = Depends(get_db)):
    prc = db.query(NexusPractice).filter(NexusPractice.id == prc_id).first()
    if not prc:
        raise HTTPException(status_code=404, detail="Prática não encontrada.")
    db.delete(prc)
    db.commit()


@router.patch("/body-zones/{zone_id}")
def update_body_zone(zone_id: int, payload: BodyZoneUpdate, db: Session = Depends(get_db)):
    z = db.query(NexusBodyZone).filter(NexusBodyZone.id == zone_id).first()
    if not z:
        raise HTTPException(status_code=404, detail="Zona não encontrada.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(z, field, val)
    z.updated_at = datetime.now()
    db.commit()
    return {"ok": True}


@router.post("/suggestions", status_code=status.HTTP_201_CREATED)
def create_suggestion(payload: SuggestionCreate, db: Session = Depends(get_db)):
    sugg = NexusSuggestion(**payload.model_dump())
    db.add(sugg)
    db.commit()
    db.refresh(sugg)
    return {"id": sugg.id}


@router.patch("/suggestions/{sugg_id}")
def update_suggestion(sugg_id: int, payload: SuggestionUpdate, db: Session = Depends(get_db)):
    sugg = db.query(NexusSuggestion).filter(NexusSuggestion.id == sugg_id).first()
    if not sugg:
        raise HTTPException(status_code=404, detail="Fetiche não encontrado.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(sugg, field, val)
    db.commit()
    return {"ok": True}


@router.patch("/suggestions/{sugg_id}/reply")
def reply_suggestion(sugg_id: int, payload: SuggestionReply, db: Session = Depends(get_db)):
    sugg = db.query(NexusSuggestion).filter(NexusSuggestion.id == sugg_id).first()
    if not sugg:
        raise HTTPException(status_code=404, detail="Fetiche não encontrado.")
    sugg.sub_reply = payload.sub_reply
    sugg.sub_comment = payload.sub_comment
    db.commit()
    return {"ok": True}


@router.delete("/suggestions/{sugg_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_suggestion(sugg_id: int, db: Session = Depends(get_db)):
    sugg = db.query(NexusSuggestion).filter(NexusSuggestion.id == sugg_id).first()
    if not sugg:
        raise HTTPException(status_code=404, detail="Fetiche não encontrado.")
    db.delete(sugg)
    db.commit()


@router.post("/scenes", status_code=status.HTTP_201_CREATED)
def create_scene(payload: SceneCreate, db: Session = Depends(get_db)):
    sc = NexusScene(
        title=payload.title,
        prep_notes=payload.prep_notes,
        warmup_notes=payload.warmup_notes,
        main_notes=payload.main_notes,
        aftercare_notes=payload.aftercare_notes,
        fetish_ids=_serialize_id_list(payload.fetish_ids),
        visible_to_sub=payload.visible_to_sub,
    )
    db.add(sc)
    db.commit()
    db.refresh(sc)
    return {"id": sc.id}


@router.patch("/scenes/{scene_id}")
def update_scene(scene_id: int, payload: SceneUpdate, db: Session = Depends(get_db)):
    sc = db.query(NexusScene).filter(NexusScene.id == scene_id).first()
    if not sc:
        raise HTTPException(status_code=404, detail="Roteiro não encontrado.")
    data = payload.model_dump(exclude_unset=True)
    if "fetish_ids" in data:
        sc.fetish_ids = _serialize_id_list(data.pop("fetish_ids"))
    for field, val in data.items():
        setattr(sc, field, val)
    db.commit()
    return {"ok": True}


@router.post("/scenes/surprise")
def surprise_scene(db: Session = Depends(get_db)):
    allowed = db.query(NexusPractice).filter(NexusPractice.response.in_(["yes", "maybe"])).all()
    if not allowed:
        raise HTTPException(status_code=400, detail="Nenhuma prática marcada como Sim ou Talvez para sortear.")
    picked = random.sample(allowed, k=min(3, len(allowed)))
    return {
        "title": "Cena Surpresa Sorteada",
        "items": [
            {"name": p.name, "category": p.category, "response": p.response, "intensity": p.intensity}
            for p in picked
        ],
    }


@router.delete("/scenes/{scene_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scene(scene_id: int, db: Session = Depends(get_db)):
    sc = db.query(NexusScene).filter(NexusScene.id == scene_id).first()
    if not sc:
        raise HTTPException(status_code=404, detail="Roteiro não encontrado.")
    db.delete(sc)
    db.commit()


# ==================== SESSÕES, AFTERCARE, SUBDROP & TOY BOX ====================

@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def create_session(payload: SessionCreate, db: Session = Depends(get_db)):
    ss = NexusSession(**payload.model_dump())
    db.add(ss)
    db.commit()
    db.refresh(ss)
    return {"id": ss.id}


@router.patch("/sessions/{sess_id}")
def update_session(sess_id: int, payload: SessionUpdate, db: Session = Depends(get_db)):
    ss = db.query(NexusSession).filter(NexusSession.id == sess_id).first()
    if not ss:
        raise HTTPException(status_code=404, detail="Sessão não encontrada.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(ss, field, val)
    db.commit()
    return {"ok": True}


@router.delete("/sessions/{sess_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(sess_id: int, db: Session = Depends(get_db)):
    ss = db.query(NexusSession).filter(NexusSession.id == sess_id).first()
    if not ss:
        raise HTTPException(status_code=404, detail="Sessão não encontrada.")
    db.delete(ss)
    db.commit()


@router.post("/toys", status_code=status.HTTP_201_CREATED)
def create_toy(payload: ToyCreate, db: Session = Depends(get_db)):
    toy = NexusToy(**payload.model_dump())
    db.add(toy)
    db.commit()
    db.refresh(toy)
    return {"id": toy.id}


@router.patch("/toys/{toy_id}")
def update_toy(toy_id: int, payload: ToyUpdate, db: Session = Depends(get_db)):
    toy = db.query(NexusToy).filter(NexusToy.id == toy_id).first()
    if not toy:
        raise HTTPException(status_code=404, detail="Acessório não encontrado.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(toy, field, val)
    db.commit()
    return {"ok": True}


@router.delete("/toys/{toy_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_toy(toy_id: int, db: Session = Depends(get_db)):
    toy = db.query(NexusToy).filter(NexusToy.id == toy_id).first()
    if not toy:
        raise HTTPException(status_code=404, detail="Acessório não encontrado.")
    db.delete(toy)
    db.commit()


# ==================== DICIONÁRIO ====================

@router.post("/glossary", status_code=status.HTTP_201_CREATED)
def create_glossary_term(payload: GlossaryCreate, db: Session = Depends(get_db)):
    item = NexusGlossaryTerm(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id}


@router.patch("/glossary/{term_id}")
def update_glossary_term(term_id: int, payload: GlossaryUpdate, db: Session = Depends(get_db)):
    item = db.query(NexusGlossaryTerm).filter(NexusGlossaryTerm.id == term_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Termo não encontrado.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, val)
    db.commit()
    return {"ok": True}


@router.delete("/glossary/{term_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_glossary_term(term_id: int, db: Session = Depends(get_db)):
    item = db.query(NexusGlossaryTerm).filter(NexusGlossaryTerm.id == term_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Termo não encontrado.")
    db.delete(item)
    db.commit()