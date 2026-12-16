import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { IamController } from './iam.controller';
import { IamService } from './iam.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
  ],
  controllers: [IamController, UsersController],
  providers: [IamService, UsersService, JwtStrategy],
  exports: [IamService, UsersService],
})
export class IamModule {}
