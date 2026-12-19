package com.example.lark.mapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.example.lark.entity.User;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface UserMapper extends BaseMapper<User> {
}
