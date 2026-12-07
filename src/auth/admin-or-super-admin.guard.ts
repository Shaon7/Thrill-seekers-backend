import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

@Injectable()
export class AdminOrSuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    const isSuperAdmin = user?.userType === 'superadmin';
    const isAdminPlayer =
      user?.userType === 'player' && user?.isAdmin === true;

    if (!isSuperAdmin && !isAdminPlayer) {
      throw new ForbiddenException('Admin access required');
    }

    return true;
  }
}
