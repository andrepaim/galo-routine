import { useSearchParams } from 'react-router-dom';
import { FamilyAccess } from '../components/FamilyAccess';

export default function Login() {
  const [query] = useSearchParams();
  const href = query.get('next') === 'pair' ? '/api/auth/google?next=pair' : '/api/auth/google';
  return <FamilyAccess googleHref={href} showFamilyNote />;
}
