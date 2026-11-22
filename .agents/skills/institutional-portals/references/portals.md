# Portal workflows

| Portal | Official entry | First read-only action |
| --- | --- | --- |
| Hermes UNAL | [UNAL HERMES](https://hermes.unal.edu.co/) | Check public research calls; for faculty CV or projects, compare a redacted export with the user's source list. |
| SIA UNAL | [Portal Académico](https://sia.unal.edu.co/index.html) | Point to the requested academic service or checklist; leave personal and student records in the portal. |
| CvLAC / GrupLAC | [Minciencias ScienTI](https://minciencias.gov.co/scienti/cvlac) | Compare a public profile or redacted export against a user-provided list; label uncertain matches. |
| SIGP | [Minciencias systems](https://minciencias.gov.co/pagina-de-contenidos/sistemas-de-informaci%C3%B3n) | Identify the call/version and prepare a requirements and attachments checklist. |
| SECOP II | [Colombia Compra Eficiente open datasets](https://www.colombiacompra.gov.co/transparencia/datos-abiertos/conjuntos-de-datos-abiertos) | Use the bounded public query below. |
| MGA Web | [DNP methodology and resources](https://www.dnp.gov.co/LaEntidad_/subdireccion-general-inversiones-seguimiento-evaluacion/direccion-proyectos-informacion-para-inversion-publica/Paginas/metodologia-general-ajustada-mga.aspx) | Draft problem, alternatives and required inputs offline. |

## Recent SECOP II processes

Run this unauthenticated, read-only query, or use an equivalent HTTP client. It excludes rows without a publication timestamp and caps the result to the latest 25 rows. Do not pass untrusted text into a shell command or interpolate it directly into a SoQL expression. For this first workflow, filter the returned rows in memory; say explicitly that such filtering only covers the sample.

```sh
curl --fail --silent --show-error --max-time 20 --get \
  'https://www.datos.gov.co/resource/p6dx-8zbt.json' \
  --data-urlencode '$select=id_del_proceso,nombre_del_procedimiento,entidad,fecha_de_publicacion_del,estado_del_procedimiento,urlproceso' \
  --data-urlencode '$where=fecha_de_publicacion_del IS NOT NULL' \
  --data-urlencode '$order=fecha_de_publicacion_del DESC,id_del_proceso DESC' \
  --data-urlencode '$limit=25'
```

Expect a JSON array. An HTTP error or non-array payload is a failed lookup, not an empty result. Use `urlproceso.url` only if it is HTTPS on `secop.gov.co` or an actual subdomain; otherwise cite the [dataset](https://www.datos.gov.co/d/p6dx-8zbt) and process ID. A date in this dataset is the publication date, not a response deadline or proof of current status. Verify deadlines and participation details on the live portal.
