// Autoria: Lucas Barros Mota (2026)
// GERADO por frontend/scripts/sincronizar-catalogo.mjs a partir de backend/contracts/catalogo-de-atributos.json.
// Não edite aqui: altere o JSON e rode `npm run catalogo:sincronizar`.
export const CATALOGO_DE_ATRIBUTOS = {
  "versao": 1,
  "tipos": [
    {
      "categoria": "BALISTICO",
      "descricao": "Arma de fogo",
      "campos": [
        {
          "chave": "tipoArma",
          "rotulo": "Tipo de arma",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Pistola",
            "Revólver",
            "Espingarda",
            "Fuzil",
            "Outra"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "modelo",
          "rotulo": "Modelo",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "calibre",
          "rotulo": "Calibre",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 30
        },
        {
          "chave": "numeroSerie",
          "rotulo": "Número de série",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 40,
          "ajuda": "Se estiver raspado ou suprimido, escreva SUPRIMIDO."
        },
        {
          "chave": "numeroRegistro",
          "rotulo": "Número de registro",
          "tipo": "texto",
          "tamanhoMaximo": 40
        },
        {
          "chave": "paisFabricacao",
          "rotulo": "País de fabricação",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "estadoConservacao",
          "rotulo": "Estado de conservação",
          "tipo": "escolha",
          "opcoes": [
            "Bom",
            "Regular",
            "Ruim"
          ]
        },
        {
          "chave": "municiada",
          "rotulo": "Municiada",
          "tipo": "booleano"
        },
        {
          "chave": "quantidadeMunicoes",
          "rotulo": "Quantidade de munições",
          "tipo": "numero",
          "valorMaximo": 10000
        }
      ]
    },
    {
      "categoria": "MUNICAO",
      "descricao": "Munição, estojo ou projétil",
      "campos": [
        {
          "chave": "natureza",
          "rotulo": "Natureza do item",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Munição íntegra",
            "Estojo",
            "Projétil"
          ]
        },
        {
          "chave": "calibre",
          "rotulo": "Calibre",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 30
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "quantidade",
          "rotulo": "Quantidade",
          "tipo": "numero",
          "obrigatorio": true,
          "valorMaximo": 1000000
        },
        {
          "chave": "material",
          "rotulo": "Material",
          "tipo": "texto",
          "tamanhoMaximo": 60
        }
      ]
    },
    {
      "categoria": "ARMA_BRANCA",
      "descricao": "Arma branca",
      "campos": [
        {
          "chave": "tipoArma",
          "rotulo": "Tipo de arma",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Faca",
            "Facão",
            "Punhal",
            "Machado",
            "Outra"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "comprimentoCm",
          "rotulo": "Comprimento (cm)",
          "tipo": "numero",
          "valorMaximo": 1000
        },
        {
          "chave": "material",
          "rotulo": "Material",
          "tipo": "texto",
          "tamanhoMaximo": 60
        }
      ]
    },
    {
      "categoria": "COMPUTADOR",
      "descricao": "Computador",
      "campos": [
        {
          "chave": "tipoComputador",
          "rotulo": "Tipo de computador",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Desktop",
            "Notebook",
            "Outro"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 60
        },
        {
          "chave": "modelo",
          "rotulo": "Modelo",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "numeroSerie",
          "rotulo": "Número de série",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 40
        },
        {
          "chave": "sistemaOperacional",
          "rotulo": "Sistema operacional",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "tipoArmazenamento",
          "rotulo": "Tipo de armazenamento",
          "tipo": "escolha",
          "opcoes": [
            "HD",
            "SSD",
            "Outro"
          ]
        },
        {
          "chave": "capacidadeGb",
          "rotulo": "Capacidade (GB)",
          "tipo": "numero",
          "valorMaximo": 1000000
        },
        {
          "chave": "quantidadeDiscos",
          "rotulo": "Quantidade de discos",
          "tipo": "numero",
          "valorMaximo": 100
        },
        {
          "chave": "estadoNaApreensao",
          "rotulo": "Estado na apreensão",
          "tipo": "escolha",
          "opcoes": [
            "Ligado",
            "Desligado"
          ]
        },
        {
          "chave": "bloqueadoOuCriptografado",
          "rotulo": "Bloqueio ou criptografia",
          "tipo": "booleano",
          "ajuda": "Informe apenas se existe; nunca registre a senha."
        }
      ]
    },
    {
      "categoria": "APARELHO_CELULAR",
      "descricao": "Aparelho celular",
      "campos": [
        {
          "chave": "tipoAparelho",
          "rotulo": "Tipo de aparelho",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Celular",
            "Smartphone",
            "Tablet"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 60
        },
        {
          "chave": "modelo",
          "rotulo": "Modelo",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "imei1",
          "rotulo": "IMEI 1",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 20,
          "ajuda": "Digite *#06# no aparelho ou leia a etiqueta sob a bateria ou a bandeja do chip."
        },
        {
          "chave": "imei2",
          "rotulo": "IMEI 2",
          "tipo": "texto",
          "tamanhoMaximo": 20
        },
        {
          "chave": "numeroLinha",
          "rotulo": "Número da linha",
          "tipo": "texto",
          "tamanhoMaximo": 20
        },
        {
          "chave": "operadora",
          "rotulo": "Operadora",
          "tipo": "texto",
          "tamanhoMaximo": 40
        },
        {
          "chave": "quantidadeChips",
          "rotulo": "Quantidade de chips SIM",
          "tipo": "numero",
          "valorMaximo": 4
        },
        {
          "chave": "cartaoMemoria",
          "rotulo": "Cartão de memória",
          "tipo": "booleano"
        },
        {
          "chave": "bloqueado",
          "rotulo": "Aparelho bloqueado",
          "tipo": "booleano"
        },
        {
          "chave": "tipoBloqueio",
          "rotulo": "Tipo de bloqueio",
          "tipo": "escolha",
          "opcoes": [
            "Senha",
            "PIN",
            "Padrão",
            "Biometria",
            "Outro"
          ]
        },
        {
          "chave": "estadoNaApreensao",
          "rotulo": "Estado na apreensão",
          "tipo": "escolha",
          "opcoes": [
            "Ligado",
            "Desligado",
            "Modo avião"
          ]
        },
        {
          "chave": "capacidadeGb",
          "rotulo": "Capacidade (GB)",
          "tipo": "numero",
          "valorMaximo": 100000
        }
      ]
    },
    {
      "categoria": "MIDIA_ARMAZENAMENTO",
      "descricao": "Mídia de armazenamento",
      "campos": [
        {
          "chave": "tipoMidia",
          "rotulo": "Tipo de mídia",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "HD externo",
            "Pen drive",
            "Cartão de memória",
            "CD ou DVD",
            "Outra"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "numeroSerie",
          "rotulo": "Número de série",
          "tipo": "texto",
          "tamanhoMaximo": 40
        },
        {
          "chave": "capacidadeGb",
          "rotulo": "Capacidade (GB)",
          "tipo": "numero",
          "valorMaximo": 1000000
        },
        {
          "chave": "sistemaArquivos",
          "rotulo": "Sistema de arquivos",
          "tipo": "texto",
          "tamanhoMaximo": 30
        }
      ]
    },
    {
      "categoria": "VEICULO",
      "descricao": "Veículo automotor",
      "campos": [
        {
          "chave": "tipoVeiculo",
          "rotulo": "Tipo de veículo",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Automóvel",
            "Motocicleta",
            "Caminhão",
            "Ônibus",
            "Outro"
          ]
        },
        {
          "chave": "marca",
          "rotulo": "Marca",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "modelo",
          "rotulo": "Modelo",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "cor",
          "rotulo": "Cor",
          "tipo": "texto",
          "tamanhoMaximo": 30
        },
        {
          "chave": "ano",
          "rotulo": "Ano",
          "tipo": "numero",
          "valorMinimo": 1900,
          "valorMaximo": 2100
        },
        {
          "chave": "placa",
          "rotulo": "Placa",
          "tipo": "texto",
          "maiusculas": true,
          "obrigatorio": true,
          "tamanhoMaximo": 10
        },
        {
          "chave": "chassi",
          "rotulo": "Chassi",
          "tipo": "texto",
          "maiusculas": true,
          "tamanhoMaximo": 30
        },
        {
          "chave": "renavam",
          "rotulo": "RENAVAM",
          "tipo": "texto",
          "tamanhoMaximo": 20
        }
      ]
    },
    {
      "categoria": "DOCUMENTO",
      "descricao": "Documento",
      "campos": [
        {
          "chave": "tipoDocumento",
          "rotulo": "Tipo de documento",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 60
        },
        {
          "chave": "numero",
          "rotulo": "Número",
          "tipo": "texto",
          "tamanhoMaximo": 40
        },
        {
          "chave": "orgaoEmissor",
          "rotulo": "Órgão emissor",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "quantidadeFolhas",
          "rotulo": "Quantidade de folhas",
          "tipo": "numero",
          "valorMaximo": 100000
        }
      ]
    },
    {
      "categoria": "DROGA",
      "descricao": "Substância entorpecente",
      "campos": [
        {
          "chave": "naturezaPresumida",
          "rotulo": "Natureza presumida",
          "tipo": "texto",
          "obrigatorio": true,
          "tamanhoMaximo": 60
        },
        {
          "chave": "massaBrutaG",
          "rotulo": "Massa bruta (g)",
          "tipo": "decimal",
          "casasDecimais": 3,
          "valorMaximo": 1000000
        },
        {
          "chave": "tipoEmbalagem",
          "rotulo": "Tipo de embalagem",
          "tipo": "texto",
          "tamanhoMaximo": 60
        },
        {
          "chave": "quantidadePorcoes",
          "rotulo": "Quantidade de porções",
          "tipo": "numero",
          "valorMaximo": 1000000
        },
        {
          "chave": "corAspecto",
          "rotulo": "Cor ou aspecto",
          "tipo": "texto",
          "tamanhoMaximo": 60
        }
      ]
    },
    {
      "categoria": "MATERIAL_BIOLOGICO",
      "descricao": "Material biológico",
      "campos": [
        {
          "chave": "tipoMaterial",
          "rotulo": "Tipo de material",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Sangue",
            "Saliva",
            "Tecido",
            "Outro"
          ]
        },
        {
          "chave": "origem",
          "rotulo": "Origem",
          "tipo": "texto",
          "tamanhoMaximo": 80
        },
        {
          "chave": "condicaoConservacao",
          "rotulo": "Condição de conservação",
          "tipo": "texto",
          "tamanhoMaximo": 80
        },
        {
          "chave": "necessitaRefrigeracao",
          "rotulo": "Necessita refrigeração",
          "tipo": "booleano"
        },
        {
          "chave": "quantidade",
          "rotulo": "Quantidade",
          "tipo": "texto",
          "tamanhoMaximo": 40,
          "ajuda": "Com a unidade, por exemplo: 5 mL."
        }
      ]
    },
    {
      "categoria": "VALORES",
      "descricao": "Valores",
      "campos": [
        {
          "chave": "moeda",
          "rotulo": "Moeda",
          "tipo": "escolha",
          "obrigatorio": true,
          "opcoes": [
            "Real (BRL)",
            "Dólar (USD)",
            "Euro (EUR)",
            "Outra"
          ]
        },
        {
          "chave": "valorTotalDeclarado",
          "rotulo": "Valor total declarado",
          "tipo": "decimal",
          "obrigatorio": true,
          "casasDecimais": 2,
          "valorMaximo": 1000000000
        },
        {
          "chave": "quantidadeCedulasMoedas",
          "rotulo": "Quantidade de cédulas ou moedas",
          "tipo": "numero",
          "valorMaximo": 100000000
        }
      ]
    },
    {
      "categoria": "OUTRO",
      "descricao": "Outro",
      "campos": []
    }
  ]
};
