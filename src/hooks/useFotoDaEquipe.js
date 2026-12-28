import { appId, storage } from '../lib/firebase.js';
import { deleteProfessorPhoto, uploadProfessorPhoto } from '../lib/professorPhoto.js';
import { apagarFotoDaEquipe, gravarBloco, gravarProfessor, subirFotoDaEquipe } from '../lib/equipe/equipeWrites.js';
import { useToast } from '../contexts/ToastContext.jsx';

// Trocar e tirar a foto de uma pessoa da equipe. A do professor mora no
// cadastro dele; a dos outros, na ficha. Vale para as duas telas de equipe.
export function useFotoDaEquipe({ db, appUser, pessoa }) {
  const toast = useToast();
  const autor = { id: appUser?.id ?? null, nome: appUser?.name ?? null };

  const salvarFoto = async (blob) => {
    try {
      if (pessoa.professor) {
        const { url, path } = await uploadProfessorPhoto(storage, appId, pessoa.professor.id, blob);
        await gravarProfessor(db, pessoa.professor.id, { photoUrl: url, photoPath: path });
      } else {
        await gravarBloco(db, pessoa, { foto: await subirFotoDaEquipe(pessoa.id, blob) }, autor);
      }
      toast.success('Foto atualizada.');
    } catch (e) {
      console.error('Erro ao salvar a foto:', e?.code || e);
      toast.error(e?.code === 'storage/unauthorized' ? 'Sem permissão no Storage. Publique as regras no console do Firebase.' : 'Não deu para salvar a foto. Tente de novo.');
    }
  };

  const removerFoto = async () => {
    try {
      if (pessoa.professor) {
        await gravarProfessor(db, pessoa.professor.id, { photoUrl: null, photoPath: null });
        deleteProfessorPhoto(storage, pessoa.professor.photoPath).catch(() => {});
      } else {
        await gravarBloco(db, pessoa, { foto: null }, autor);
        apagarFotoDaEquipe(pessoa.ficha?.foto?.path).catch(() => {});
      }
      toast.success('Foto removida.');
    } catch (e) {
      console.error('Erro ao remover a foto:', e?.code || e);
      toast.error('Não deu para remover a foto.');
    }
  };

  return { salvarFoto, removerFoto };
}
