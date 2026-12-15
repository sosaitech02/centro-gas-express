import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { IamController } from './iam.controller';
import { IamService } from './iam.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
  ],
  controllers: [IamController],
  providers: [IamService, JwtStrategy],
  exports: [IamService],
})
export class IamModule {}
