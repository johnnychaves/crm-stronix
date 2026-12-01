// Monta trechos de log no desenho do Controle de acesso da Next Fit, com
// CRLF, como no Windows. Nenhum dado é real.
export const userIdDe = (idCliente) => (10n ** 29n + BigInt(idCliente)).toString();

// userId: undefined = o do idCliente; null = sem UserID (como o ErrorCode 16);
// texto = esse texto como UserID.
export function bloco({ quando, idCliente = 18726562, utc = 1796029106, errorCode = 0, status = 1, userId } = {}) {
  const uid = userId === undefined ? userIdDe(idCliente) : userId;
  const linhas = [
    `${quando} Intelbras.Notification = {`,
    '   "Channel" : 0,',
    '   "Events" : [',
    '      {',
    '         "Action" : "Pulse",',
    '         "Code" : "AccessControl",',
    '         "Data" : {',
    '            "CardName" : "PESSOA TESTE",',
    '            "CardNo" : "00000000",',
    '            "CardStatus" : 0,',
    '            "DoorAction" : true,',
    `            "ErrorCode" : ${errorCode},`,
    '            "ImageInfo" : [',
    '               {',
    '                  "Height" : 480,',
    '                  "Length" : 1024,',
    '                  "Offset" : 0,',
    '                  "Type" : 0,',
    '                  "Width" : 640',
    '               }',
    '            ],',
    '            "Method" : 15,',
    '            "OpenDoorType" : "Face",',
    '            "ReaderID" : "1",',
    `            "RealUTC" : ${utc},`,
    '            "Similarity" : 99,',
    '            "SnapPath" : "/mnt/teste.jpg",',
    `            "Status" : ${status},`,
    ...(uid === null
      ? [`            "UTC" : ${utc}`]
      : [`            "UTC" : ${utc},`, `            "UserID" : "${uid}",`, '            "UserType" : 0']),
    '         },',
    '         "Index" : 0',
    '      }',
    '   ],',
    '   "Time" : "30-11-2026 05:58:26"',
    '}',
    '',
  ];
  return `${linhas.join('\r\n')}\r\n`;
}

export const loop = (quando) => `${quando} Loop: ESTADO_POLLING\r\n`;
export const linhaUserId = (quando, idCliente) => `${quando} Intelbras.Notification.AccessControl.UserID=${userIdDe(idCliente)}\r\n`;
