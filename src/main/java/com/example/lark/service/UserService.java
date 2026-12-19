package com.example.lark.service;

import com.example.lark.dto.LoginDTO;
import com.example.lark.entity.User;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;
import com.example.lark.vo.UserVO;


public interface UserService extends IService<User> {
    User addUser(User user);
    UserVO login(LoginDTO loginDTO);
    //模糊分页查询
    IPage<User> pageQuery(Page<User> page,String username);
}
